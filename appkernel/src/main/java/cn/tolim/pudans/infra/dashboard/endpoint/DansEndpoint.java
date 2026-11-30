package cn.tolim.pudans.infra.dashboard.endpoint;

import cn.tolim.pudans.contract.agent.Sandbox;
import cn.tolim.pudans.core.agent.sandbox.SandboxGateway;
import cn.tolim.pudans.core.agent.sandbox.SandboxGateways;
import cn.tolim.pudans.extension.contract.ApiGroups;
import cn.tolim.pudans.extension.contract.GroupVersion;
import cn.tolim.pudans.extension.contract.endpoint.CustomEndpoint;
import cn.tolim.pudans.infra.contract.dashboard.DansOverview;
import cn.tolim.pudans.infra.contract.dashboard.SandboxLiveSummary;
import cn.tolim.pudans.infra.contract.dashboard.SandboxStatusSummary;
import cn.tolim.pudans.infra.r2dbc.agent.sandbox.SandboxStatusRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelModelRepository;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springdoc.core.fn.builders.apiresponse.Builder;
import org.springdoc.webflux.core.fn.SpringdocRouteBuilder;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.reactive.function.server.ServerResponse;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Mono;

@Slf4j
@Component
@RequiredArgsConstructor
public class DansEndpoint implements CustomEndpoint {

    private static final String E2B_PROVIDER = "e2b";

    private final AiChannelModelRepository aiChannelModelRepository;

    private final SandboxStatusRepository sandboxStatusRepository;

    private final SandboxGateways sandboxGateways;

    // 注册 DANS 概览路由并声明响应模型。
    @Override
    public RouterFunction<ServerResponse> endpoint() {
        var tag = "DansV1alpha1";
        return SpringdocRouteBuilder.route()
                .GET("/dans/-/overview", this::overview, builder -> builder
                        .operationId("GetDansOverview")
                        .description("Aggregated model adaptation and sandbox status counters for DANS.")
                        .tag(tag)
                        .response(Builder.responseBuilder().implementation(DansOverview.class)))
                .build();
    }

    // 聚合失败时记录日志并返回统一的服务端错误。
    private Mono<ServerResponse> overview(ServerRequest request) {
        return aggregate()
                .flatMap(overview -> ServerResponse.ok().bodyValue(overview))
                .onErrorResume(error -> {
                    log.warn("无法聚合 DANS 概览", error);
                    return Mono.error(new ResponseStatusException(
                            HttpStatus.INTERNAL_SERVER_ERROR, "DANS 概览聚合失败。"));
                });
    }

    // 并行汇总已适配模型与沙箱状态。
    Mono<DansOverview> aggregate() {
        return Mono.zip(
                        aiChannelModelRepository.countDistinctModelIds(),
                        sandboxStatusRepository.countByStatus().collectList(),
                        liveSandboxes())
                .map(tuple -> new DansOverview(
                        tuple.getT1(), summarizeSandboxes(tuple.getT2()), tuple.getT3()));
    }

    // 实时计数必须区分未配置、查询失败和真实零值。
    Mono<SandboxLiveSummary> liveSandboxes() {
        var gateway = sandboxGateways.find(E2B_PROVIDER).filter(SandboxGateway::configured);
        if (gateway.isEmpty()) {
            return Mono.just(new SandboxLiveSummary(SandboxLiveSummary.NOT_CONFIGURED, null));
        }
        return gateway.get()
                .liveRunning()
                .map(running -> new SandboxLiveSummary(SandboxLiveSummary.OK, running))
                .switchIfEmpty(Mono.just(
                        new SandboxLiveSummary(SandboxLiveSummary.UNAVAILABLE, null)))
                .onErrorResume(error -> {
                    log.warn("无法读取 E2B 实时沙箱数量", error);
                    return Mono.just(new SandboxLiveSummary(SandboxLiveSummary.UNAVAILABLE, null));
                });
    }

    // 按枚举顺序补零并汇总全部沙箱状态。
    private static SandboxStatusSummary summarizeSandboxes(
            List<SandboxStatusRepository.StatusTotal> totals) {
        var statuses = new LinkedHashMap<String, Long>();
        for (var status : Sandbox.Status.values()) {
            statuses.put(status.getCode(), 0L);
        }
        for (var total : totals) {
            statuses.merge(total.status().getCode(), total.total(), Long::sum);
        }
        var total = statuses.values().stream().mapToLong(Long::longValue).sum();
        return new SandboxStatusSummary(total, Collections.unmodifiableMap(statuses));
    }

    // 声明概览接口所属的版本。
    @Override
    public GroupVersion groupVersion() {
        return GroupVersion.parseAPIVersion(ApiGroups.API_VERSION);
    }
}
