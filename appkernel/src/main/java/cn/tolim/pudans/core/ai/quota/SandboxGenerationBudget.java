package cn.tolim.pudans.core.ai.quota;

import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.properties.AiProperties;
import cn.tolim.pudans.infra.r2dbc.ai.quota.AiQuotaReservationRepository;
import java.math.BigDecimal;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class SandboxGenerationBudget {

    private final AiQuotaReservationRepository reservations;

    private final AiProperties properties;

    // 沙箱运行按预扣与结算积分累计，超过配置额度即拒绝新任务。
    public Mono<Void> check(UUID runId, BigDecimal quotedCredits) {
        return Mono.<Void>defer(() -> {
            if (runId == null) {
                return Mono.<Void>error(new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "sandbox-generation-run-required",
                        "沙箱生成预算校验缺少运行标识。"));
            }
            if (quotedCredits == null || quotedCredits.signum() < 0) {
                return Mono.<Void>error(new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "sandbox-generation-budget-invalid",
                        "沙箱生成报价积分不能为空或负数。"));
            }
            var limit = properties.getSandboxGenerationBudgetCredits();
            if (limit == null || limit.signum() <= 0) {
                return Mono.<Void>error(new ApiException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "sandbox-generation-budget-not-configured",
                        "沙箱生成预算尚未配置。"));
            }
            return reservations
                    .generationCreditsByRun(runId)
                    .defaultIfEmpty(BigDecimal.ZERO)
                    .flatMap(used -> used.add(quotedCredits).compareTo(limit) > 0
                            ? Mono.<Void>error(new ApiException(
                                    HttpStatus.TOO_MANY_REQUESTS,
                                    "sandbox-generation-budget-exceeded",
                                    "本次沙箱运行的生成预算不足。"))
                            : Mono.<Void>empty())
                    .onErrorMap(
                            error -> !(error instanceof ApiException),
                            error -> new ApiException(
                                    HttpStatus.SERVICE_UNAVAILABLE,
                                    "sandbox-generation-budget-unavailable",
                                    "沙箱生成预算暂时不可用，已拒绝本次操作。",
                                    error));
        });
    }
}
