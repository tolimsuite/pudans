package cn.tolim.pudans.core.ai.quota;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.AiQuotaAssignment;
import cn.tolim.pudans.contract.ai.AiQuotaPlan;
import cn.tolim.pudans.contract.ai.AiQuotaReservation;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.properties.AiProperties;
import cn.tolim.pudans.infra.r2dbc.ai.quota.AiQuotaReservationRepository;
import cn.tolim.pudans.infra.r2dbc.ai.quota.AiQuotaUsage;
import cn.tolim.pudans.infra.redis.AiQuotaWindowStore;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith({MockitoExtension.class, OutputCaptureExtension.class})
class AiQuotasTest {

    private static final Instant NOW = Instant.parse("2026-11-25T02:00:00Z");

    private static final RequestIdentity IDENTITY = new RequestIdentity("alice", "workspace-a");

    private static final UUID RUN_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");

    private static final UUID TASK_ID = UUID.fromString("00000000-0000-0000-0000-000000000002");

    @Mock
    AiQuotaAssignments assignments;

    @Mock
    AiQuotaReservationRepository reservations;

    @Mock
    AiQuotaWindowStore windows;

    private AiProperties properties;

    private AiQuotas service;

    @BeforeEach
    void setUp() {
        properties = new AiProperties();
        properties.setReservationTtl(Duration.ofMinutes(15));
        service = new AiQuotas(assignments, reservations, windows, properties);
        service.setClock(Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void returnsAnUnconfiguredSnapshotWithoutAnAssignment() {
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.empty());

        var snapshot = service.snapshot(IDENTITY, Set.of()).block();

        assertThat(snapshot).isNotNull();
        assertThat(snapshot.fiveHour().configured()).isFalse();
        assertThat(snapshot.fiveHour().remainingPercent()).isZero();
        assertThat(snapshot.weekly().limit()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(snapshot.toolCalls().unit()).isEqualTo("calls");
        assertThat(snapshot.mcp().configured()).isFalse();
    }

    @Test
    void calculatesCreditsAndTheStrictestCallBuckets() {
        var assignment = assignment(NOW.minus(Duration.ofDays(2)));
        var plan = plan();
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(new AiQuotaAssignments.ResolvedQuota(assignment, plan)));
        when(reservations.fiveHourUsage(
                        "user", "alice", NOW.minus(Duration.ofHours(5))))
                .thenReturn(Mono.just(new AiQuotaUsage(
                        BigDecimal.valueOf(400),
                        50,
                        10,
                        NOW.minus(Duration.ofHours(1)))));
        var weeklyStart = assignment.weeklyAnchorAt();
        when(reservations.weeklyUsage("user", "alice", weeklyStart))
                .thenReturn(Mono.just(new AiQuotaUsage(
                        BigDecimal.valueOf(1000),
                        495,
                        20,
                        NOW.minus(Duration.ofHours(2)))));

        var snapshot = service.snapshot(IDENTITY, Set.of()).block();

        assertThat(snapshot).isNotNull();
        assertThat(snapshot.fiveHour().remainingPercent()).isEqualTo(60);
        assertThat(snapshot.weekly().remainingPercent()).isEqualTo(80);
        assertThat(snapshot.toolCalls().remainingPercent()).isEqualTo(1);
        assertThat(snapshot.toolCalls().resetsAt()).isEqualTo(weeklyStart.plus(Duration.ofDays(7)));
        assertThat(snapshot.mcp().remainingPercent()).isEqualTo(80);
    }

    @Test
    void returnsAnExistingReservationForTheSameIdempotencyKey() {
        var existing = reservation(AiSupportValues.RESERVED);
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.just(existing));
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(resolved(assignment(NOW.minus(Duration.ofDays(2))))));

        var result = service.reserve(IDENTITY, Set.of(), request()).block();

        assertThat(result).isSameAs(existing);
        verify(windows, never()).reserve(any(), any(), any(), any(), any(), any(), any());
        verify(windows, never()).release(any(), any());
        verify(reservations, never()).insert(any());
    }

    @Test
    void rejectsAnIdempotencyKeyReservedForAnotherQuotaSubject() {
        var existing = reservation(AiSupportValues.RESERVED);
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.just(existing));
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(resolved(assignment(
                        "workspace", "workspace-b", NOW.minus(Duration.ofDays(2))))));

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(409);
                            assertThat(api.getCode()).isEqualTo("ai-quota-idempotency-conflict");
                        }))
                .verify();

        verify(windows, never()).reserve(any(), any(), any(), any(), any(), any(), any());
        verify(reservations, never()).insert(any());
    }

    @Test
    void rejectsAReplayWithDifferentWorkIdentity() {
        var existing = reservation(AiSupportValues.RESERVED);
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.just(existing));
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(resolved(assignment(NOW.minus(Duration.ofDays(2))))));

        for (var mismatch : List.of(
                new AiQuotas.ReservationRequest(
                        UUID.randomUUID(), TASK_ID, BigDecimal.TEN, 1, 1, "reserve-1"),
                new AiQuotas.ReservationRequest(
                        RUN_ID, UUID.randomUUID(), BigDecimal.TEN, 1, 1, "reserve-1"))) {
            StepVerifier.create(service.reserve(IDENTITY, Set.of(), mismatch))
                    .expectErrorSatisfies(error -> assertThat(error)
                            .isInstanceOfSatisfying(ApiException.class, api -> {
                                assertThat(api.getStatusCode().value()).isEqualTo(409);
                                assertThat(api.getCode())
                                        .isEqualTo("ai-quota-idempotency-conflict");
                            }))
                    .verify();
        }

        verify(windows, never()).reserve(any(), any(), any(), any(), any(), any(), any());
        verify(reservations, never()).insert(any());
    }

    @Test
    void rejectsAReplayWithDifferentReservedDemand() {
        var existing = reservation(AiSupportValues.RESERVED);
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.just(existing));
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(resolved(assignment(NOW.minus(Duration.ofDays(2))))));

        for (var mismatch : List.of(
                new AiQuotas.ReservationRequest(RUN_ID, TASK_ID, BigDecimal.ONE, 1, 1, "reserve-1"),
                new AiQuotas.ReservationRequest(RUN_ID, TASK_ID, BigDecimal.TEN, 2, 1, "reserve-1"),
                new AiQuotas.ReservationRequest(RUN_ID, TASK_ID, BigDecimal.TEN, 1, 2, "reserve-1"))) {
            StepVerifier.create(service.reserve(IDENTITY, Set.of(), mismatch))
                    .expectErrorSatisfies(error -> assertThat(error)
                            .isInstanceOfSatisfying(ApiException.class, api -> {
                                assertThat(api.getStatusCode().value()).isEqualTo(409);
                                assertThat(api.getCode())
                                        .isEqualTo("ai-quota-idempotency-conflict");
                            }))
                    .verify();
        }

        verify(windows, never()).reserve(any(), any(), any(), any(), any(), any(), any());
        verify(reservations, never()).insert(any());
    }

    @Test
    void rejectsAReplayOfAReleasedReservation() {
        var released = reservation(AiSupportValues.RELEASED);
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.just(released));

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(409);
                            assertThat(api.getCode()).isEqualTo("quota-reservation-inactive");
                        }))
                .verify();

        verifyNoInteractions(assignments, windows);
        verify(reservations, never()).insert(any());
        verify(reservations, never()).insertWithinGenerationBudget(any(), any());
    }

    @Test
    void rejectsAReplayOfASettledReservation() {
        var settled = reservation(AiSupportValues.SETTLED);
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.just(settled));

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(409);
                            assertThat(api.getCode()).isEqualTo("quota-reservation-inactive");
                        }))
                .verify();

        verifyNoInteractions(assignments, windows);
        verify(reservations, never()).insert(any());
        verify(reservations, never()).insertWithinGenerationBudget(any(), any());
    }

    @Test
    void rejectsAReplayOfAnExpiredReservation() {
        var expired = reservation(AiSupportValues.RESERVED, NOW);
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.just(expired));

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(409);
                            assertThat(api.getCode()).isEqualTo("quota-reservation-inactive");
                        }))
                .verify();

        verifyNoInteractions(assignments, windows);
        verify(reservations, never()).insert(any());
        verify(reservations, never()).insertWithinGenerationBudget(any(), any());
    }

    @Test
    void returnsTheWinningReservationWhenAConcurrentInsertConflicts() {
        var assignment = assignment(NOW.minus(Duration.ofDays(2)));
        var existing = reservation(AiSupportValues.RESERVED);
        when(reservations.findByIdempotencyKey("reserve-1"))
                .thenReturn(Mono.empty(), Mono.just(existing));
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(resolved(assignment)));
        when(reservations.settledFiveHourUsage(
                        "user", "alice", NOW.minus(Duration.ofHours(5))))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(reservations.settledWeeklyUsage("user", "alice", assignment.weeklyAnchorAt()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(windows.reserve(any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.just(AiQuotaWindowStore.ReservationResult.RESERVED));
        when(windows.release(any(), any())).thenReturn(Mono.empty());
        when(reservations.insertWithinGenerationBudget(any(), any()))
                .thenReturn(Mono.error(new IllegalStateException("duplicate idempotency key")));

        var result = service.reserve(IDENTITY, Set.of(), request()).block();

        assertThat(result).isSameAs(existing);
        verify(windows).release(any(), any());
    }

    @Test
    void rejectsTheWinningReservationWhenAConcurrentInsertBelongsToAnotherSubject() {
        var assignment = assignment(NOW.minus(Duration.ofDays(2)));
        var existing = reservation("workspace", "workspace-b", AiSupportValues.RESERVED);
        when(reservations.findByIdempotencyKey("reserve-1"))
                .thenReturn(Mono.empty(), Mono.just(existing));
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(resolved(assignment)));
        when(reservations.settledFiveHourUsage(
                        "user", "alice", NOW.minus(Duration.ofHours(5))))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(reservations.settledWeeklyUsage("user", "alice", assignment.weeklyAnchorAt()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(windows.reserve(any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.just(AiQuotaWindowStore.ReservationResult.RESERVED));
        when(windows.release(any(), any())).thenReturn(Mono.empty());
        when(reservations.insertWithinGenerationBudget(any(), any()))
                .thenReturn(Mono.error(new IllegalStateException("duplicate idempotency key")));

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(409);
                            assertThat(api.getCode()).isEqualTo("ai-quota-idempotency-conflict");
                        }))
                .verify();

        verify(windows).release(any(), any());
    }

    @Test
    void reservesThroughTheRedisWindowAndPersistsTheReservation() {
        var assignment = assignment(NOW.minus(Duration.ofDays(2)));
        var plan = plan();
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.empty());
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(new AiQuotaAssignments.ResolvedQuota(assignment, plan)));
        when(reservations.settledFiveHourUsage(
                        "user", "alice", NOW.minus(Duration.ofHours(5))))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(reservations.settledWeeklyUsage("user", "alice", assignment.weeklyAnchorAt()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(windows.reserve(
                        any(),
                        any(),
                        any(),
                        any(),
                        any(),
                        any(),
                        any()))
                .thenReturn(Mono.just(AiQuotaWindowStore.ReservationResult.RESERVED));
        when(reservations.insertWithinGenerationBudget(any(), any()))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0)));

        var result = service.reserve(IDENTITY, Set.of(), request()).block();

        assertThat(result).isNotNull();
        assertThat(result.status()).isEqualTo("reserved");
        assertThat(result.idempotencyKey()).isEqualTo("reserve-1");
        assertThat(result.reservedCredits()).isEqualByComparingTo(BigDecimal.TEN);
        assertThat(result.expiresAt()).isEqualTo(NOW.plus(Duration.ofMinutes(15)));
    }

    @Test
    void rejectsAndReleasesTheRedisWindowWhenTheGenerationBudgetIsExhausted() {
        var assignment = assignment(NOW.minus(Duration.ofDays(2)));
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.empty());
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(new AiQuotaAssignments.ResolvedQuota(assignment, plan())));
        when(reservations.settledFiveHourUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(reservations.settledWeeklyUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(windows.reserve(any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.just(AiQuotaWindowStore.ReservationResult.RESERVED));
        when(reservations.insertWithinGenerationBudget(any(), any())).thenReturn(Mono.empty());
        when(windows.release(any(), any())).thenReturn(Mono.empty());

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(429);
                            assertThat(api.getCode()).isEqualTo("sandbox-generation-budget-exceeded");
                        }))
                .verify();

        verify(windows).release(any(), any());
        verify(reservations, never()).insert(any());
    }

    @Test
    void rejectsGenerationWithoutAConfiguredBudgetBeforeReservingAnything() {
        properties.setSandboxGenerationBudgetCredits(BigDecimal.ZERO);
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.empty());
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(resolved(assignment(NOW.minus(Duration.ofDays(2))))));

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(503);
                            assertThat(api.getCode())
                                    .isEqualTo("sandbox-generation-budget-not-configured");
                        }))
                .verify();

        verifyNoInteractions(windows);
        verify(reservations, never()).insert(any());
        verify(reservations, never()).insertWithinGenerationBudget(any(), any());
    }

    @Test
    void keepsAgentReservationsOutsideTheGenerationBudget() {
        var assignment = assignment(NOW.minus(Duration.ofDays(2)));
        when(reservations.findByIdempotencyKey(anyString())).thenReturn(Mono.empty());
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(resolved(assignment)));
        when(reservations.settledFiveHourUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(reservations.settledWeeklyUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(windows.reserve(any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.just(AiQuotaWindowStore.ReservationResult.RESERVED));
        when(reservations.insert(any())).thenAnswer(invocation -> Mono.just(invocation.getArgument(0)));

        for (var agentRequest : List.of(
                new AiQuotas.ReservationRequest(
                        RUN_ID, null, BigDecimal.TEN, 1, 1, "reserve-1"),
                new AiQuotas.ReservationRequest(
                        null, null, BigDecimal.TEN, 1, 1, "reserve-2"))) {
            assertThat(service.reserve(IDENTITY, Set.of(), agentRequest).block()).isNotNull();
        }

        verify(reservations, times(2)).insert(any());
        verify(reservations, never()).insertWithinGenerationBudget(any(), any());
    }

    @Test
    void surfacesTheOriginalInsertFailureForAnAgentReservation() {
        var assignment = assignment(NOW.minus(Duration.ofDays(2)));
        var failure = new IllegalStateException("database unavailable");
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.empty());
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(resolved(assignment)));
        when(reservations.settledFiveHourUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(reservations.settledWeeklyUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(windows.reserve(any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.just(AiQuotaWindowStore.ReservationResult.RESERVED));
        when(windows.release(any(), any())).thenReturn(Mono.empty());
        when(reservations.insert(any())).thenReturn(Mono.error(failure));

        var request = new AiQuotas.ReservationRequest(
                RUN_ID, null, BigDecimal.TEN, 1, 0, "reserve-1");

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(503);
                            assertThat(api.getCode()).isEqualTo("ai-quota-unavailable");
                            assertThat(api.getCause()).isSameAs(failure);
                        }))
                .verify();

        verify(windows).release(any(), any());
        verify(reservations, never()).insertWithinGenerationBudget(any(), any());
    }

    @Test
    void surfacesTheOriginalInsertFailureForABudgetedReservation() {
        var assignment = assignment(NOW.minus(Duration.ofDays(2)));
        var failure = new IllegalStateException("database unavailable");
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.empty());
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(resolved(assignment)));
        when(reservations.settledFiveHourUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(reservations.settledWeeklyUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(windows.reserve(any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.just(AiQuotaWindowStore.ReservationResult.RESERVED));
        when(windows.release(any(), any())).thenReturn(Mono.empty());
        when(reservations.insertWithinGenerationBudget(any(), any()))
                .thenReturn(Mono.error(failure));

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(503);
                            assertThat(api.getCode()).isEqualTo("ai-quota-unavailable");
                            assertThat(api.getCause()).isSameAs(failure);
                        }))
                .verify();

        verify(windows).release(any(), any());
        verify(reservations, never()).insert(any());
    }

    @Test
    void allowsOnlyOneOfTwoConcurrentGenerationReservationsToUseTheRunBudget() {
        var assignment = assignment(NOW.minus(Duration.ofDays(2)));
        var first = new AiQuotas.ReservationRequest(
                RUN_ID, TASK_ID, BigDecimal.valueOf(60), 0, 0, "reserve-1");
        var second = new AiQuotas.ReservationRequest(
                RUN_ID, UUID.randomUUID(), BigDecimal.valueOf(60), 0, 0, "reserve-2");
        when(reservations.findByIdempotencyKey(anyString())).thenReturn(Mono.empty());
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(resolved(assignment)));
        when(reservations.settledFiveHourUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(reservations.settledWeeklyUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(windows.reserve(any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.delay(Duration.ofMillis(20))
                        .thenReturn(AiQuotaWindowStore.ReservationResult.RESERVED));
        when(windows.release(any(), any())).thenReturn(Mono.empty());
        var spent = new AtomicReference<>(BigDecimal.ZERO);
        var attempts = new AtomicInteger();
        when(reservations.insertWithinGenerationBudget(any(), any())).thenAnswer(invocation -> {
            var reservation = invocation.getArgument(0, AiQuotaReservation.class);
            attempts.incrementAndGet();
            return Mono.delay(Duration.ofMillis(20)).then(Mono.defer(() -> {
                synchronized (spent) {
                    var total = spent.get().add(reservation.reservedCredits());
                    if (total.compareTo(properties.getSandboxGenerationBudgetCredits()) > 0) {
                        return Mono.empty();
                    }
                    spent.set(total);
                    return Mono.just(reservation);
                }
            }));
        });

        var results = Mono.zip(
                        service.reserve(IDENTITY, Set.of(), first).materialize(),
                        service.reserve(IDENTITY, Set.of(), second).materialize())
                .block();

        assertThat(results).isNotNull();
        assertThat(attempts).hasValue(2);
        assertThat(List.of(results.getT1().isOnNext(), results.getT2().isOnNext()))
                .containsExactlyInAnyOrder(true, false);
        var rejected = results.getT1().isOnNext() ? results.getT2() : results.getT1();
        assertThat(rejected.getThrowable())
                .isInstanceOfSatisfying(ApiException.class, api -> {
                    assertThat(api.getStatusCode().value()).isEqualTo(429);
                    assertThat(api.getCode()).isEqualTo("sandbox-generation-budget-exceeded");
                });
        assertThat(spent.get()).isEqualByComparingTo(BigDecimal.valueOf(60));
    }

    @Test
    void failsClosedWhenTheQuotaWindowStoreIsUnavailable() {
        var assignment = assignment(NOW.minus(Duration.ofDays(2)));
        var plan = plan();
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.empty());
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.just(new AiQuotaAssignments.ResolvedQuota(assignment, plan)));
        when(reservations.settledFiveHourUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(reservations.settledWeeklyUsage(anyString(), anyString(), any()))
                .thenReturn(Mono.just(AiQuotaUsage.empty()));
        when(windows.reserve(any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.error(new IllegalStateException("redis unavailable")));

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(503);
                            assertThat(api.getCode()).isEqualTo("ai-quota-unavailable");
                        }))
                .verify();
    }

    @Test
    void rejectsAReservationWithoutConfiguredQuota() {
        when(reservations.findByIdempotencyKey("reserve-1")).thenReturn(Mono.empty());
        when(assignments.findForIdentity("alice", "workspace-a", Set.of()))
                .thenReturn(Mono.empty());

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> assertThat(api.getCode())
                                .isEqualTo("ai-quota-not-configured")))
                .verify();
    }

    @Test
    void rejectsAReservationWithoutAnIdempotencyKeyReactively() {
        var request = new AiQuotas.ReservationRequest(
                UUID.randomUUID(),
                null,
                BigDecimal.TEN,
                1,
                1,
                " ");

        StepVerifier.create(service.reserve(IDENTITY, Set.of(), request))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> assertThat(api.getCode())
                                .isEqualTo("ai-quota-idempotency-required")))
                .verify();

        verifyNoInteractions(assignments, reservations, windows);
    }

    @Test
    void rejectsANegativeSettlementReactively() {
        StepVerifier.create(service.settle(UUID.randomUUID(), BigDecimal.ONE, -1, 0))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> assertThat(api.getCode())
                                .isEqualTo("ai-quota-demand-invalid")))
                .verify();

        verifyNoInteractions(reservations, windows);
    }

    @Test
    void settlesAndReleasesTheRedisHotWindow() {
        var existing = reservation(AiSupportValues.RESERVED);
        var settled = reservation(AiSupportValues.SETTLED);
        when(reservations.findById(existing.id()))
                .thenReturn(Mono.just(existing));
        when(reservations.settle(existing.id(), BigDecimal.TEN, 1, 1, NOW))
                .thenReturn(Mono.just(settled));
        when(windows.settle(any(), any())).thenReturn(Mono.empty());

        var result = service.settle(existing.id(), BigDecimal.TEN, 1, 1).block();

        assertThat(result).isNotNull();
        assertThat(result.status()).isEqualTo("settled");
        verify(windows).settle(any(), any());
    }

    @Test
    void rejectsASettlementThatLostTheConditionalUpdateToARelease() {
        var existing = reservation(AiSupportValues.RESERVED);
        var released = reservation(AiSupportValues.RELEASED);
        when(reservations.findById(existing.id())).thenReturn(Mono.just(existing));
        when(reservations.settle(existing.id(), BigDecimal.TEN, 1, 1, NOW))
                .thenReturn(Mono.just(released));

        StepVerifier.create(service.settle(existing.id(), BigDecimal.TEN, 1, 1))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(409);
                            assertThat(api.getCode())
                                    .isEqualTo("ai-quota-reservation-released");
                        }))
                .verify();

        verify(windows, never()).settle(any(), any());
    }

    @Test
    void failsClosedWhenTheSettlementRowDisappears() {
        var existing = reservation(AiSupportValues.RESERVED);
        when(reservations.findById(existing.id())).thenReturn(Mono.just(existing));
        when(reservations.settle(existing.id(), BigDecimal.TEN, 1, 1, NOW))
                .thenReturn(Mono.empty());

        StepVerifier.create(service.settle(existing.id(), BigDecimal.TEN, 1, 1))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(404);
                            assertThat(api.getCode())
                                    .isEqualTo("ai-quota-reservation-not-found");
                        }))
                .verify();

        verify(windows, never()).settle(any(), any());
        verify(windows, never()).release(any(), any());
    }

    @Test
    void settlesAReservationForItsOwnReservedAmount() {
        var existing = reservation(AiSupportValues.RESERVED);
        var settled = reservation(AiSupportValues.SETTLED);
        when(reservations.findById(existing.id())).thenReturn(Mono.just(existing));
        when(reservations.settle(existing.id(), BigDecimal.TEN, 1, 1, NOW))
                .thenReturn(Mono.just(settled));
        when(windows.settle(any(), any())).thenReturn(Mono.empty());

        var result = service.settleReserved(existing.id()).block();

        assertThat(result).isNotNull();
        assertThat(result.status()).isEqualTo("settled");
        verify(reservations).settle(existing.id(), BigDecimal.TEN, 1, 1, NOW);
    }

    @Test
    void capsTheSettlementAtTheReservedAmount() {
        var existing = reservation(AiSupportValues.RESERVED);
        var settled = reservation(AiSupportValues.SETTLED);
        when(reservations.findById(existing.id())).thenReturn(Mono.just(existing));
        when(reservations.settle(existing.id(), BigDecimal.TEN, 1, 1, NOW))
                .thenReturn(Mono.just(settled));
        when(windows.settle(any(), any())).thenReturn(Mono.empty());

        var result = service.settle(
                        existing.id(), new BigDecimal("999"), 5, 9)
                .block();

        assertThat(result).isNotNull();
        assertThat(result.status()).isEqualTo("settled");
        verify(reservations).settle(existing.id(), BigDecimal.TEN, 1, 1, NOW);
        verify(windows).settle(any(), any());
    }

    @Test
    void reappliesTheRedisSettlementForAnAlreadySettledReservation() {
        var settled = reservation(AiSupportValues.SETTLED);
        when(reservations.findById(settled.id())).thenReturn(Mono.just(settled));
        when(windows.settle(any(), any())).thenReturn(Mono.empty());

        var result = service.settleReserved(settled.id()).block();

        assertThat(result).isSameAs(settled);
        verify(reservations, never()).settle(any(), any(), anyInt(), anyInt(), any());
        verify(windows).settle(any(), any());
    }

    @Test
    void keepsTheRecordedAmountWhenSettlementIsReplayedWithDifferentActuals() {
        var settled = reservation(AiSupportValues.SETTLED);
        when(reservations.findById(settled.id())).thenReturn(Mono.just(settled));
        when(windows.settle(any(), any())).thenReturn(Mono.empty());

        var result = service.settle(settled.id(), BigDecimal.ONE, 0, 0).block();

        assertThat(result).isSameAs(settled);
        verify(reservations, never()).settle(any(), any(), anyInt(), anyInt(), any());
        verify(windows).settle(any(), any());
    }

    @Test
    void failsClosedWhenTheRedisReplayForASettledReservationIsUnavailable() {
        var settled = reservation(AiSupportValues.SETTLED);
        when(reservations.findById(settled.id())).thenReturn(Mono.just(settled));
        when(windows.settle(any(), any()))
                .thenReturn(Mono.error(new IllegalStateException("redis unavailable")));

        StepVerifier.create(service.settleReserved(settled.id()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(503);
                            assertThat(api.getCode()).isEqualTo("ai-quota-unavailable");
                        }))
                .verify();
    }

    @Test
    void rejectsSettlingAReleasedReservation() {
        var released = reservation(AiSupportValues.RELEASED);
        when(reservations.findById(released.id())).thenReturn(Mono.just(released));

        StepVerifier.create(service.settleReserved(released.id()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(409);
                            assertThat(api.getCode()).isEqualTo("ai-quota-reservation-released");
                        }))
                .verify();

        verify(reservations, never()).settle(any(), any(), anyInt(), anyInt(), any());
    }

    @Test
    void rejectsSettlingAMissingReservation() {
        var reservationId = UUID.randomUUID();
        when(reservations.findById(reservationId)).thenReturn(Mono.empty());

        StepVerifier.create(service.settleReserved(reservationId))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(404);
                            assertThat(api.getCode()).isEqualTo("ai-quota-reservation-not-found");
                        }))
                .verify();

        verify(reservations, never()).settle(any(), any(), anyInt(), anyInt(), any());
    }

    @Test
    void releasesAndRemovesTheRedisHotWindow() {
        var existing = reservation(AiSupportValues.RESERVED);
        var released = reservation(AiSupportValues.RELEASED);
        when(reservations.findById(existing.id())).thenReturn(Mono.just(existing));
        when(reservations.release(existing.id())).thenReturn(Mono.just(released));
        when(windows.release(any(), any())).thenReturn(Mono.empty());

        var result = service.release(existing.id()).block();

        assertThat(result).isNotNull();
        assertThat(result.status()).isEqualTo("released");
        verify(windows).release(any(), any());
    }

    @Test
    void doesNotRemoveASettledHotWindowWhenReleaseLostToSettlement() {
        var existing = reservation(AiSupportValues.RESERVED);
        var settled = reservation(AiSupportValues.SETTLED);
        when(reservations.findById(existing.id())).thenReturn(Mono.just(existing));
        when(reservations.release(existing.id())).thenReturn(Mono.just(settled));

        var result = service.release(existing.id()).block();

        assertThat(result).isNotNull();
        assertThat(result.status()).isEqualTo("settled");
        verify(windows, never()).release(any(), any());
    }

    @Test
    void failsClosedWhenTheReleaseRowDisappears() {
        var existing = reservation(AiSupportValues.RESERVED);
        when(reservations.findById(existing.id())).thenReturn(Mono.just(existing));
        when(reservations.release(existing.id())).thenReturn(Mono.empty());

        StepVerifier.create(service.release(existing.id()))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(404);
                            assertThat(api.getCode())
                                    .isEqualTo("ai-quota-reservation-not-found");
                        }))
                .verify();

        verify(windows, never()).release(any(), any());
    }

    @Test
    void replaysTheRedisReleaseForAnAlreadyReleasedReservation() {
        var released = reservation(AiSupportValues.RELEASED);
        when(reservations.findById(released.id())).thenReturn(Mono.just(released));
        when(windows.release(any(), any())).thenReturn(Mono.empty());

        var result = service.release(released.id()).block();

        assertThat(result).isSameAs(released);
        verify(reservations, never()).release(any());
        verify(windows).release(any(), any());
    }

    @Test
    void reclaimsExpiredOrphansAndClearsTheirHotWindows() {
        var first = reservation(AiSupportValues.RESERVED);
        var second = reservation(AiSupportValues.RESERVED);
        when(reservations.releaseExpiredOrphans(NOW, 100)).thenReturn(Flux.just(first, second));
        when(windows.release(any(), any())).thenReturn(Mono.empty());

        var result = service.reclaimExpired(100).collectList().block();

        assertThat(result).containsExactly(first, second);
        verify(windows, times(2)).release(any(), any());
    }

    @Test
    void clampsAnOutOfRangeReclaimBatchBeforeQuerying() {
        when(reservations.releaseExpiredOrphans(NOW, 1)).thenReturn(Flux.empty());
        when(reservations.releaseExpiredOrphans(NOW, 1000)).thenReturn(Flux.empty());

        service.reclaimExpired(-5).blockLast();
        service.reclaimExpired(100_000).blockLast();

        verify(reservations).releaseExpiredOrphans(NOW, 1);
        verify(reservations).releaseExpiredOrphans(NOW, 1000);
        verifyNoInteractions(windows);
    }

    @Test
    void leavesHotWindowsUntouchedWhenNothingIsExpired() {
        when(reservations.releaseExpiredOrphans(NOW, 100)).thenReturn(Flux.empty());

        assertThat(service.reclaimExpired(100).collectList().block()).isEmpty();

        verifyNoInteractions(windows);
    }

    @Test
    void clearsAReclaimedWindowOnceAcrossRepeatedScans() {
        var released = reservation(AiSupportValues.RELEASED);
        when(reservations.releaseExpiredOrphans(NOW, 100))
                .thenReturn(Flux.just(released))
                .thenReturn(Flux.empty());
        when(windows.release(any(), any())).thenReturn(Mono.empty());

        assertThat(service.reclaimExpired(100).collectList().block()).containsExactly(released);
        assertThat(service.reclaimExpired(100).collectList().block()).isEmpty();

        verify(windows, times(1)).release(any(), any());
    }

    @Test
    void logsAndContinuesWhenAnExpiredHotWindowCannotBeCleared(CapturedOutput output) {
        var first = reservation(AiSupportValues.RESERVED);
        var second = reservation(AiSupportValues.RESERVED);
        when(reservations.releaseExpiredOrphans(NOW, 100)).thenReturn(Flux.just(first, second));
        when(windows.release(any(), any()))
                .thenReturn(Mono.error(new IllegalStateException("redis unavailable")))
                .thenReturn(Mono.empty());

        var result = service.reclaimExpired(100).collectList().block();

        assertThat(result).containsExactly(first, second);
        assertThat(output)
                .contains("过期配额预占已释放但热窗口清理失败")
                .contains(first.id().toString());
        verify(windows, times(2)).release(any(), any());
    }

    @Test
    void failsClosedWhenTheExpiredReservationSweepIsUnavailable() {
        when(reservations.releaseExpiredOrphans(NOW, 100))
                .thenReturn(Flux.error(new IllegalStateException("database unavailable")));

        StepVerifier.create(service.reclaimExpired(100))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(503);
                            assertThat(api.getCode()).isEqualTo("ai-quota-unavailable");
                        }))
                .verify();

        verifyNoInteractions(windows);
    }

    private static AiQuotas.ReservationRequest request() {
        return new AiQuotas.ReservationRequest(
                RUN_ID,
                TASK_ID,
                BigDecimal.TEN,
                1,
                1,
                "reserve-1");
    }

    private static AiQuotaAssignment assignment(Instant anchor) {
        return assignment("user", "alice", anchor);
    }

    private static AiQuotaAssignment assignment(
            String subjectType, String subjectId, Instant anchor) {
        return new AiQuotaAssignment(
                UUID.randomUUID(),
                subjectType,
                subjectId,
                UUID.randomUUID(),
                anchor,
                null,
                anchor,
                "active",
                anchor,
                anchor);
    }

    private static AiQuotaAssignments.ResolvedQuota resolved(AiQuotaAssignment assignment) {
        return new AiQuotaAssignments.ResolvedQuota(assignment, plan());
    }

    private static AiQuotaPlan plan() {
        return new AiQuotaPlan(
                UUID.randomUUID(),
                "test-plan",
                "Test Plan",
                BigDecimal.valueOf(1000),
                BigDecimal.valueOf(5000),
                100,
                500,
                50,
                200,
                18_000,
                7,
                "assignment_start",
                "active",
                NOW,
                NOW);
    }

    private static AiQuotaReservation reservation(String status) {
        return reservation(status, NOW.plus(Duration.ofMinutes(15)));
    }

    private static AiQuotaReservation reservation(String status, Instant expiresAt) {
        return reservation("user", "alice", status, expiresAt);
    }

    private static AiQuotaReservation reservation(
            String subjectType, String subjectId, String status) {
        return reservation(
                subjectType, subjectId, status, NOW.plus(Duration.ofMinutes(15)));
    }

    private static AiQuotaReservation reservation(
            String subjectType,
            String subjectId,
            String status,
            Instant expiresAt) {
        return new AiQuotaReservation(
                UUID.randomUUID(),
                subjectType,
                subjectId,
                UUID.randomUUID(),
                RUN_ID,
                TASK_ID,
                BigDecimal.TEN,
                "settled".equals(status) ? BigDecimal.TEN : BigDecimal.ZERO,
                1,
                "settled".equals(status) ? 1 : 0,
                1,
                "settled".equals(status) ? 1 : 0,
                NOW,
                NOW.minus(Duration.ofDays(2)),
                status,
                "reserve-1",
                expiresAt,
                NOW,
                "settled".equals(status) ? NOW : null);
    }

    private static final class AiSupportValues {

        private static final String RESERVED = "reserved";

        private static final String SETTLED = "settled";

        private static final String RELEASED = "released";
    }
}
