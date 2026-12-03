package cn.tolim.pudans.core.ai.quota;

import cn.tolim.pudans.contract.ai.AiQuotaPlan;
import cn.tolim.pudans.contract.ai.AiQuotaReservation;
import cn.tolim.pudans.contract.ai.dto.AiQuotaSnapshot;
import cn.tolim.pudans.core.ai.AiSupport;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.properties.AiProperties;
import cn.tolim.pudans.infra.r2dbc.ai.quota.AiQuotaReservationRepository;
import cn.tolim.pudans.infra.r2dbc.ai.quota.AiQuotaUsage;
import cn.tolim.pudans.infra.redis.AiQuotaWindowStore;
import cn.tolim.pudans.infra.utils.PudansTime;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Collection;
import java.util.Objects;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Service
@Slf4j
@RequiredArgsConstructor
public class AiQuotas {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private static final Duration FIVE_HOURS = Duration.ofHours(5);

    private static final Duration WEEKLY = Duration.ofDays(7);

    private static final int MAX_RECLAIM_BATCH = 1000;

    private static final ZoneId DISPLAY_ZONE = PudansTime.BEIJING;

    private static final DateTimeFormatter WEEKLY_LABEL =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(DISPLAY_ZONE);

    private final AiQuotaAssignments assignments;

    private final AiQuotaReservationRepository reservations;

    private final AiQuotaWindowStore windows;

    private final AiProperties properties;

    private Clock clock = Clock.systemUTC();

    public Mono<AiQuotaSnapshot> snapshot(RequestIdentity identity, Collection<String> roles) {
        return assignments
                .findForIdentity(identity.ownerId(), identity.workspaceId(), roles)
                .flatMap(this::snapshot)
                .switchIfEmpty(Mono.just(unconfigured()));
    }

    public Mono<AiQuotaSnapshot> snapshot(String subjectType, String subjectId) {
        return assignments
                .find(subjectType, subjectId)
                .flatMap(this::snapshot)
                .switchIfEmpty(Mono.just(unconfigured()));
    }

    // 预扣先查幂等键，再按当前主体解析套餐，避免重复扣减。
    public Mono<AiQuotaReservation> reserve(
            RequestIdentity identity,
            Collection<String> roles,
            ReservationRequest request) {
        if (request == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "ai-quota-reservation-body-required",
                    "配额预扣请求不能为空。"));
        }
        return Mono.defer(() -> {
            var idempotencyKey = AiSupport.requiredText(
                    request.idempotencyKey(),
                    "ai-quota-idempotency-required",
                    "配额预扣幂等键不能为空。");
            return reservations
                    .findByIdempotencyKey(idempotencyKey)
                    .flatMap(existing ->
                            validateExistingReservation(identity, roles, request, existing))
                    .switchIfEmpty(Mono.defer(() -> assignments
                            .findForIdentity(identity.ownerId(), identity.workspaceId(), roles)
                            .switchIfEmpty(Mono.error(notConfigured()))
                            .flatMap(resolved ->
                                    reserveNew(
                                            identity,
                                            roles,
                                            resolved,
                                            request,
                                            idempotencyKey))));
        });
    }

    // 结算以预扣额度为上限，异常用量不会放大实际扣费。
    public Mono<AiQuotaReservation> settle(
            UUID reservationId,
            BigDecimal actualCredits,
            int actualToolCalls,
            int actualMcpCalls) {
        return Mono.defer(() -> {
            var credits = nonNegative(actualCredits);
            var toolCalls = nonNegative(actualToolCalls, "工具调用次数不能为负数。");
            var mcpCalls = nonNegative(actualMcpCalls, "MCP 调用次数不能为负数。");
            return reservations
                    .findById(reservationId)
                    .switchIfEmpty(Mono.error(reservationNotFound()))
                    .flatMap(existing -> {
                        if (AiSupport.RELEASED.equals(existing.status())) {
                            return Mono.error(new ApiException(
                                    HttpStatus.CONFLICT,
                                    "ai-quota-reservation-released",
                                    "已释放的配额预扣不能结算。"));
                        }
                        var cappedCredits = capped(credits, existing.reservedCredits());
                        var cappedToolCalls = capped(toolCalls, existing.reservedToolCalls());
                        var cappedMcpCalls = capped(mcpCalls, existing.reservedMcpCalls());
                        if (cappedCredits.compareTo(credits) < 0
                                || cappedToolCalls < toolCalls
                                || cappedMcpCalls < mcpCalls) {
                            log.warn(
                                    "配额结算超过预扣，已按预扣上限结算：reservation={}",
                                    reservationId);
                        }
                        var settled = AiSupport.SETTLED.equals(existing.status())
                                ? Mono.just(existing)
                                : reservations.settle(
                                        reservationId,
                                        cappedCredits,
                                        cappedToolCalls,
                                        cappedMcpCalls,
                                        Instant.now(clock));
                        return settled
                                .switchIfEmpty(Mono.error(reservationNotFound()))
                                .flatMap(result -> {
                                    if (!AiSupport.SETTLED.equals(result.status())) {
                                        return Mono.error(new ApiException(
                                                HttpStatus.CONFLICT,
                                                "ai-quota-reservation-released",
                                                "配额预扣已被释放，不能结算。"));
                                    }
                                    return windows
                                            .settle(scope(result), result.id())
                                            .thenReturn(result);
                                });
                    })
                    .onErrorMap(
                            error -> !(error instanceof ApiException),
                            this::quotaUnavailable);
        });
    }

    // 生成任务没有精确用量，成功时按预扣额度结算。
    public Mono<AiQuotaReservation> settleReserved(UUID reservationId) {
        return reservations
                .findById(reservationId)
                .switchIfEmpty(Mono.error(reservationNotFound()))
                .flatMap(existing -> AiSupport.SETTLED.equals(existing.status())
                        ? windows.settle(scope(existing), existing.id()).thenReturn(existing)
                        : settle(
                                reservationId,
                                existing.reservedCredits(),
                                nonNegative(
                                        existing.reservedToolCalls() == null
                                                ? 0
                                                : existing.reservedToolCalls(),
                                        "工具调用次数不能为负数。"),
                                nonNegative(
                                        existing.reservedMcpCalls() == null
                                                ? 0
                                                : existing.reservedMcpCalls(),
                                        "MCP 调用次数不能为负数。")))
                .onErrorMap(
                        error -> !(error instanceof ApiException),
                        this::quotaUnavailable);
    }

    // 释放只回收未结算预占，已结算记录保持幂等返回。
    public Mono<AiQuotaReservation> release(UUID reservationId) {
        return reservations
                .findById(reservationId)
                .switchIfEmpty(Mono.error(reservationNotFound()))
                .flatMap(existing -> {
                    if (AiSupport.SETTLED.equals(existing.status())) {
                        return Mono.just(existing);
                    }
                    var released = AiSupport.RESERVED.equals(existing.status())
                            ? reservations.release(reservationId)
                            : Mono.just(existing);
                    return released
                            .switchIfEmpty(Mono.error(reservationNotFound()))
                            .flatMap(result -> {
                                if (!AiSupport.RELEASED.equals(result.status())) {
                                    return Mono.just(result);
                                }
                                return windows
                                        .release(scope(result), result.id())
                                        .thenReturn(result);
                            });
                })
                .onErrorMap(
                        error -> !(error instanceof ApiException),
                        this::quotaUnavailable);
    }

    // 回收过期孤儿预占，Redis 热窗口清理失败只记录告警，数据库状态保持已释放。
    public Flux<AiQuotaReservation> reclaimExpired(int limit) {
        var boundedLimit = Math.max(1, Math.min(limit, MAX_RECLAIM_BATCH));
        return reservations
                .releaseExpiredOrphans(Instant.now(clock), boundedLimit)
                .concatMap(released -> windows
                        .release(scope(released), released.id())
                        .onErrorResume(error -> {
                            log.warn(
                                    "过期配额预占已释放但热窗口清理失败：reservation={}",
                                    released.id(),
                                    error);
                            return Mono.empty();
                        })
                        .thenReturn(released))
                .onErrorMap(
                        error -> !(error instanceof ApiException),
                        this::quotaUnavailable);
    }

    // 首次预扣先校验套餐窗口与沙箱预算，再原子写入热窗口。
    private Mono<AiQuotaReservation> reserveNew(
            RequestIdentity identity,
            Collection<String> roles,
            AiQuotaAssignments.ResolvedQuota resolved,
            ReservationRequest request,
            String idempotencyKey) {
        var plan = resolved.plan();
        if (!AiSupport.ACTIVE.equals(plan.status()) || !validWindows(plan)) {
            return Mono.error(notConfigured());
        }
        var generationRun = request.taskId() != null && request.runId() != null;
        var generationBudget = generationRun
                ? properties.getSandboxGenerationBudgetCredits()
                : null;
        if (generationRun && (generationBudget == null || generationBudget.signum() <= 0)) {
            return Mono.error(generationBudgetNotConfigured());
        }
        var now = Instant.now(clock);
        var weeklyStart = weeklyPeriodStart(resolved.assignment().weeklyAnchorAt(), now);
        var scope = new AiQuotaWindowStore.Scope(
                resolved.assignment().subjectType(),
                resolved.assignment().subjectId(),
                now,
                weeklyStart);
        var creditDemand = nonNegative(request.credits());
        var toolDemand = nonNegative(request.toolCalls(), "工具调用次数不能为负数。");
        var mcpDemand = nonNegative(request.mcpCalls(), "MCP 调用次数不能为负数。");
        var demand = new AiQuotaWindowStore.Amount(creditDemand, toolDemand, mcpDemand);
        var reservation = new AiQuotaReservation(
                UUID.randomUUID(),
                resolved.assignment().subjectType(),
                resolved.assignment().subjectId(),
                plan.id(),
                request.runId(),
                request.taskId(),
                demand.credits(),
                BigDecimal.ZERO,
                demand.toolCalls(),
                0,
                demand.mcpCalls(),
                0,
                now,
                weeklyStart,
                AiSupport.RESERVED,
                idempotencyKey,
                now.plus(properties.getReservationTtl()),
                now,
                null);
        return reservations
                .settledFiveHourUsage(
                        scope.subjectType(), scope.subjectId(), now.minus(FIVE_HOURS))
                .zipWith(reservations.settledWeeklyUsage(
                        scope.subjectType(), scope.subjectId(), weeklyStart))
                .flatMap(settled -> windows
                        .reserve(
                                scope,
                                new AiQuotaWindowStore.Limit(
                                        plan.fiveHourCredits(),
                                        plan.fiveHourToolCalls(),
                                        plan.fiveHourMcpCalls()),
                                new AiQuotaWindowStore.Limit(
                                        plan.weeklyCredits(),
                                        plan.weeklyToolCalls(),
                                        plan.weeklyMcpCalls()),
                                amount(settled.getT1()),
                                amount(settled.getT2()),
                                demand,
                                reservation.id())
                        .flatMap(result -> result == AiQuotaWindowStore.ReservationResult.RESERVED
                                ? Mono.just(reservation)
                                : Mono.error(new ApiException(
                                        HttpStatus.TOO_MANY_REQUESTS,
                                        "ai-quota-insufficient",
                                        "剩余配额不足。"))))
                .flatMap(ignored -> insertReservation(
                        scope,
                        reservation,
                        generationBudget,
                        idempotencyKey,
                        identity,
                        roles,
                        request))
                .onErrorMap(
                        error -> !(error instanceof ApiException),
                        this::quotaUnavailable);
    }

    // 落库失败时释放热窗口预留，避免额度被无记录占用。
    private Mono<AiQuotaReservation> insertReservation(
            AiQuotaWindowStore.Scope scope,
            AiQuotaReservation reservation,
            BigDecimal generationBudget,
            String idempotencyKey,
            RequestIdentity identity,
            Collection<String> roles,
            ReservationRequest request) {
        if (generationBudget == null) {
            return reservations
                    .insert(reservation)
                    .onErrorResume(error -> releaseAndRethrow(
                            scope, reservation.id(), idempotencyKey, identity, roles, request, error))
                    .switchIfEmpty(Mono.error(quotaUnavailable(
                            new IllegalStateException("配额预扣写入未返回记录。"))));
        }
        return reservations
                .insertWithinGenerationBudget(reservation, generationBudget)
                .onErrorResume(error -> releaseAndRethrow(
                        scope, reservation.id(), idempotencyKey, identity, roles, request, error))
                .switchIfEmpty(Mono.defer(() -> rejectGenerationBudget(
                        scope, reservation.id(), idempotencyKey, identity, roles, request)));
    }

    // 释放热窗口后优先复用幂等记录，否则保留原始落库错误。
    private Mono<AiQuotaReservation> releaseAndRethrow(
            AiQuotaWindowStore.Scope scope,
            UUID reservationId,
            String idempotencyKey,
            RequestIdentity identity,
            Collection<String> roles,
            ReservationRequest request,
            Throwable error) {
        return windows
                .release(scope, reservationId)
                .then(reservations.findByIdempotencyKey(idempotencyKey))
                .flatMap(existing -> validateExistingReservation(identity, roles, request, existing))
                .switchIfEmpty(Mono.defer(() -> {
                    log.warn("配额预扣写入失败：reservation={}", reservationId, error);
                    return Mono.error(error);
                }));
    }

    // 生成预算不足时释放预扣，幂等命中则复用已有记录。
    private Mono<AiQuotaReservation> rejectGenerationBudget(
            AiQuotaWindowStore.Scope scope,
            UUID reservationId,
            String idempotencyKey,
            RequestIdentity identity,
            Collection<String> roles,
            ReservationRequest request) {
        return windows
                .release(scope, reservationId)
                .then(reservations.findByIdempotencyKey(idempotencyKey))
                .flatMap(existing -> validateExistingReservation(identity, roles, request, existing))
                .switchIfEmpty(Mono.error(generationBudgetExceeded()));
    }

    // 幂等命中只接受参数一致且仍在有效期内的预留。
    private Mono<AiQuotaReservation> validateExistingReservation(
            RequestIdentity identity,
            Collection<String> roles,
            ReservationRequest request,
            AiQuotaReservation existing) {
        if (!AiSupport.RESERVED.equals(existing.status())
                || existing.expiresAt() == null
                || !existing.expiresAt().isAfter(Instant.now(clock))) {
            return Mono.error(reservationInactive());
        }
        return assignments
                .findForIdentity(identity.ownerId(), identity.workspaceId(), roles)
                .switchIfEmpty(Mono.error(notConfigured()))
                .flatMap(resolved -> {
                    var assignment = resolved.assignment();
                    var sameSubject = Objects.equals(existing.subjectType(), assignment.subjectType())
                            && Objects.equals(existing.subjectId(), assignment.subjectId());
                    var sameWork = Objects.equals(existing.runId(), request.runId())
                            && Objects.equals(existing.taskId(), request.taskId());
                    var reservedToolCalls =
                            existing.reservedToolCalls() == null ? 0 : existing.reservedToolCalls();
                    var reservedMcpCalls =
                            existing.reservedMcpCalls() == null ? 0 : existing.reservedMcpCalls();
                    var sameDemand = existing.reservedCredits() != null
                            && existing.reservedCredits()
                                    .compareTo(nonNegative(request.credits()))
                                    == 0
                            && reservedToolCalls
                                    == nonNegative(
                                            request.toolCalls(), "工具调用次数不能为负数。")
                            && reservedMcpCalls
                                    == nonNegative(
                                            request.mcpCalls(), "MCP 调用次数不能为负数。");
                    return sameSubject && sameWork && sameDemand
                            ? Mono.just(existing)
                            : Mono.error(idempotencyConflict());
                });
    }

    private Mono<AiQuotaSnapshot> snapshot(AiQuotaAssignments.ResolvedQuota resolved) {
        var plan = resolved.plan();
        if (!AiSupport.ACTIVE.equals(plan.status()) || !validWindows(plan)) {
            return Mono.just(unconfigured());
        }
        var now = Instant.now(clock);
        var weeklyStart = weeklyPeriodStart(resolved.assignment().weeklyAnchorAt(), now);
        var subjectType = resolved.assignment().subjectType();
        var subjectId = resolved.assignment().subjectId();
        var weeklyEnd = weeklyStart.plus(WEEKLY);
        return reservations
                .fiveHourUsage(subjectType, subjectId, now.minus(FIVE_HOURS))
                .zipWith(reservations.weeklyUsage(subjectType, subjectId, weeklyStart))
                .map(usage -> {
                    var fiveHourReset = usage.getT1().oldestEventAt() == null
                            ? now.plus(FIVE_HOURS)
                            : usage.getT1().oldestEventAt().plus(FIVE_HOURS);
                    var fiveHour = creditsBucket(
                            usage.getT1().credits(), plan.fiveHourCredits(), fiveHourReset, now);
                    var weekly = weeklyBucket(
                            usage.getT2().credits(), plan.weeklyCredits(), weeklyEnd, now);
                    var toolCalls = strictest(
                            callsBucket(
                                    usage.getT1().toolCalls(),
                                    plan.fiveHourToolCalls(),
                                    fiveHourReset,
                                    now),
                            callsBucket(
                                    usage.getT2().toolCalls(),
                                    plan.weeklyToolCalls(),
                                    weeklyEnd,
                                    now));
                    var mcp = strictest(
                            callsBucket(
                                    usage.getT1().mcpCalls(),
                                    plan.fiveHourMcpCalls(),
                                    fiveHourReset,
                                    now),
                            callsBucket(
                                    usage.getT2().mcpCalls(),
                                    plan.weeklyMcpCalls(),
                                    weeklyEnd,
                                    now));
                    return new AiQuotaSnapshot(fiveHour, weekly, toolCalls, mcp);
                });
    }

    private static AiQuotaSnapshot.AiQuotaBucket creditsBucket(
            BigDecimal used, BigDecimal limit, Instant resetsAt, Instant now) {
        return new AiQuotaSnapshot.AiQuotaBucket(
                remainingPercent(used, limit),
                relativeLabel(resetsAt, now),
                resetsAt,
                used,
                limit,
                "credits",
                true);
    }

    private static AiQuotaSnapshot.AiQuotaBucket weeklyBucket(
            BigDecimal used, BigDecimal limit, Instant resetsAt, Instant now) {
        return new AiQuotaSnapshot.AiQuotaBucket(
                remainingPercent(used, limit),
                WEEKLY_LABEL.format(resetsAt),
                resetsAt,
                used,
                limit,
                "credits",
                true);
    }

    private static AiQuotaSnapshot.AiQuotaBucket callsBucket(
            int used, int limit, Instant resetsAt, Instant now) {
        return new AiQuotaSnapshot.AiQuotaBucket(
                remainingPercent(BigDecimal.valueOf(used), BigDecimal.valueOf(limit)),
                relativeLabel(resetsAt, now),
                resetsAt,
                BigDecimal.valueOf(used),
                BigDecimal.valueOf(limit),
                "calls",
                true);
    }

    private static AiQuotaSnapshot.AiQuotaBucket strictest(
            AiQuotaSnapshot.AiQuotaBucket fiveHour,
            AiQuotaSnapshot.AiQuotaBucket weekly) {
        if (fiveHour.remainingPercent() < weekly.remainingPercent()) {
            return fiveHour;
        }
        if (weekly.remainingPercent() < fiveHour.remainingPercent()) {
            return weekly;
        }
        return fiveHour.resetsAt().isAfter(weekly.resetsAt())
                ? weekly
                : fiveHour;
    }

    private static int remainingPercent(BigDecimal used, BigDecimal limit) {
        if (limit == null || limit.signum() <= 0 || used == null) {
            return 0;
        }
        var remaining = limit.subtract(used);
        if (remaining.signum() <= 0) {
            return 0;
        }
        var percent = remaining
                .multiply(HUNDRED)
                .divide(limit, 0, RoundingMode.FLOOR)
                .intValue();
        return Math.max(0, Math.min(100, percent));
    }

    private static String relativeLabel(Instant resetsAt, Instant now) {
        var remaining = Duration.between(now, resetsAt);
        if (remaining.isNegative() || remaining.isZero()) {
            return "即将恢复";
        }
        var hours = remaining.toHours();
        var minutes = remaining.minusHours(hours).toMinutes();
        if (hours > 0) {
            return minutes > 0
                    ? hours + " 小时 " + minutes + " 分后"
                    : hours + " 小时后";
        }
        return Math.max(1, minutes) + " 分钟后";
    }

    static Instant weeklyPeriodStart(Instant anchor, Instant now) {
        if (anchor == null || !now.isAfter(anchor)) {
            return anchor;
        }
        var elapsed = Duration.between(anchor, now);
        var periods = elapsed.dividedBy(WEEKLY);
        return anchor.plus(WEEKLY.multipliedBy(periods));
    }

    private static boolean validWindows(AiQuotaPlan plan) {
        return Integer.valueOf(18_000).equals(plan.fiveHourWindowSeconds())
                && Integer.valueOf(7).equals(plan.weeklyWindowDays())
                && "assignment_start".equals(plan.weeklyAnchorMode());
    }

    private static AiQuotaWindowStore.Amount amount(AiQuotaUsage usage) {
        return new AiQuotaWindowStore.Amount(
                usage.credits(), usage.toolCalls(), usage.mcpCalls());
    }

    private static AiQuotaWindowStore.Scope scope(AiQuotaReservation reservation) {
        return new AiQuotaWindowStore.Scope(
                reservation.subjectType(),
                reservation.subjectId(),
                reservation.fiveHourBucketAt(),
                reservation.weeklyPeriodStart());
    }

    private static BigDecimal nonNegative(BigDecimal value) {
        var resolved = value == null ? BigDecimal.ZERO : value;
        if (resolved.signum() < 0) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "ai-quota-demand-invalid",
                    "配额预扣数量不能为负数。");
        }
        return resolved;
    }

    private static int nonNegative(int value, String message) {
        if (value < 0) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "ai-quota-demand-invalid",
                    message);
        }
        return value;
    }

    // 实际用量不得超过预扣，避免供应商异常导致高扣费。
    private static BigDecimal capped(BigDecimal actual, BigDecimal reserved) {
        var limit = reserved == null ? BigDecimal.ZERO : reserved;
        return actual.compareTo(limit) > 0 ? limit : actual;
    }

    // 结算用量不得超过预留上限，防止超额扣减。
    private static int capped(int actual, Integer reserved) {
        var limit = reserved == null ? 0 : reserved;
        return Math.min(actual, limit);
    }

    private static AiQuotaSnapshot unconfigured() {
        return new AiQuotaSnapshot(
                new AiQuotaSnapshot.AiQuotaBucket(
                        0, "", null, BigDecimal.ZERO, BigDecimal.ZERO, "credits", false),
                new AiQuotaSnapshot.AiQuotaBucket(
                        0, "", null, BigDecimal.ZERO, BigDecimal.ZERO, "credits", false),
                new AiQuotaSnapshot.AiQuotaBucket(
                        0, "", null, BigDecimal.ZERO, BigDecimal.ZERO, "calls", false),
                new AiQuotaSnapshot.AiQuotaBucket(
                        0, "", null, BigDecimal.ZERO, BigDecimal.ZERO, "calls", false));
    }

    private static ApiException notConfigured() {
        return new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "ai-quota-not-configured",
                "当前主体尚未配置有效配额。");
    }

    private static ApiException reservationNotFound() {
        return new ApiException(
                HttpStatus.NOT_FOUND,
                "ai-quota-reservation-not-found",
                "配额预扣记录不存在。");
    }

    private static ApiException idempotencyConflict() {
        return new ApiException(
                HttpStatus.CONFLICT,
                "ai-quota-idempotency-conflict",
                "幂等键已被其他配额请求使用。");
    }

    private static ApiException reservationInactive() {
        return new ApiException(
                HttpStatus.CONFLICT,
                "quota-reservation-inactive",
                "配额预扣已结束或已过期。");
    }

    private static ApiException generationBudgetExceeded() {
        return new ApiException(
                HttpStatus.TOO_MANY_REQUESTS,
                "sandbox-generation-budget-exceeded",
                "本次沙箱运行的生成预算不足。");
    }

    private static ApiException generationBudgetNotConfigured() {
        return new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "sandbox-generation-budget-not-configured",
                "沙箱生成预算尚未配置。");
    }

    private ApiException quotaUnavailable(Throwable error) {
        return new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "ai-quota-unavailable",
                "配额热窗口不可用，已拒绝本次操作。",
                error);
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }

    public record ReservationRequest(
            UUID runId,
            UUID taskId,
            BigDecimal credits,
            int toolCalls,
            int mcpCalls,
            String idempotencyKey) {}
}
