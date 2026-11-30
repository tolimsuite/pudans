package cn.tolim.pudans.core.agent.sandbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.Sandbox;
import cn.tolim.pudans.infra.redis.ReactiveRedisTokenLease.LeaseResult;
import cn.tolim.pudans.infra.redis.ReactiveRedisTokenLease.TokenLease;
import cn.tolim.pudans.infra.r2dbc.agent.AgentRunRepository;
import cn.tolim.pudans.infra.r2dbc.agent.AgentSessionRepository;
import cn.tolim.pudans.infra.r2dbc.agent.sandbox.SandboxStore;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class SandboxExpiryLifecycleTest {

    private static final Instant NOW = Instant.parse("2026-11-25T08:00:00Z");

    private static final UUID SESSION_ID = UUID.randomUUID();

    private static final String WORKSPACE_ROOT = "/home/pudans/workspace";

    private static final String PROVIDER_STATE = "{\"sandboxId\":\"provider-sandbox-1\"}";

    @Mock
    SandboxStore store;

    @Mock
    AgentSessionRepository sessions;

    @Mock
    AgentRunRepository runs;

    @Mock
    SandboxGateways gateways;

    @Mock
    SandboxLeases leases;

    @Mock
    SandboxExecGuard guard;

    @Mock
    SandboxEvents events;

    @Mock
    SandboxAudit audits;

    @Mock
    SandboxSnapshots snapshots;

    @Mock
    SandboxGateway gateway;

    private Sandboxes sandboxes;

    @BeforeEach
    void setUp() {
        var properties = new SandboxProperties();
        properties.setTemplate("default-template");
        properties.setRegion("cn-shanghai");
        properties.setWorkspaceRoot(WORKSPACE_ROOT);
        properties.setDefaultTtl(Duration.ofHours(24));
        sandboxes = new Sandboxes(
                store,
                sessions,
                runs,
                gateways,
                leases,
                guard,
                events,
                audits,
                snapshots,
                properties);
        sandboxes.setClock(Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void expiresADueSandboxByDestroyingTheProviderBeforeRecordingTheTerminalState() {
        var due = row(Sandbox.Status.READY, PROVIDER_STATE, NOW.minusSeconds(1));
        var expired = row(due.id(), Sandbox.Status.EXPIRED, PROVIDER_STATE, NOW.minusSeconds(1));
        when(store.findById(due.id())).thenReturn(Mono.just(due));
        stubConfiguredGateway();
        stubLease(due.id());
        when(gateway.destroy(due.id(), PROVIDER_STATE)).thenReturn(Mono.empty());
        when(store.markExpired(due.id(), NOW)).thenReturn(Mono.just(expired));
        when(events.publish(any(), any(), any())).thenReturn(Mono.empty());

        StepVerifier.create(sandboxes.expireDue(due))
                .assertNext(result -> assertThat(result.status()).isEqualTo(Sandbox.Status.EXPIRED))
                .verifyComplete();

        InOrder order = inOrder(gateway, store, events, audits);
        order.verify(gateway).destroy(due.id(), PROVIDER_STATE);
        order.verify(store).markExpired(due.id(), NOW);
        order.verify(events)
                .publish(
                        eq(due.id()),
                        eq(SandboxEvents.EXPIRED),
                        argThat(data -> Sandbox.Status.EXPIRED.equals(data.get("status"))
                                && due.expiresAt().equals(data.get("expiresAt"))));
        order.verify(audits)
                .expired(argThat(sandbox -> sandbox.id().equals(due.id())
                        && sandbox.status() == Sandbox.Status.EXPIRED));
    }

    @Test
    void leavesAFutureDeadlineUntouched() {
        var future = row(Sandbox.Status.READY, PROVIDER_STATE, NOW.plusSeconds(3_600));

        StepVerifier.create(sandboxes.expireDue(future))
                .assertNext(result -> assertThat(result).isSameAs(future))
                .verifyComplete();

        verifyNoInteractions(store, leases, gateways, gateway, events, audits);
    }

    @Test
    void expiresASandboxWhoseDeadlineEqualsTheCurrentInstant() {
        var due = row(Sandbox.Status.READY, PROVIDER_STATE, NOW);
        var expired = row(due.id(), Sandbox.Status.EXPIRED, PROVIDER_STATE, NOW);
        when(store.findById(due.id())).thenReturn(Mono.just(due));
        stubConfiguredGateway();
        stubLease(due.id());
        when(gateway.destroy(due.id(), PROVIDER_STATE)).thenReturn(Mono.empty());
        when(store.markExpired(due.id(), NOW)).thenReturn(Mono.just(expired));
        when(events.publish(any(), any(), any())).thenReturn(Mono.empty());

        StepVerifier.create(sandboxes.expireDue(due))
                .assertNext(result -> assertThat(result.status()).isEqualTo(Sandbox.Status.EXPIRED))
                .verifyComplete();

        verify(gateway).destroy(due.id(), PROVIDER_STATE);
        verify(store).markExpired(due.id(), NOW);
    }

    @Test
    void renewalBetweenTheDueScanAndTheLeasePreventsExpiry() {
        var due = row(Sandbox.Status.READY, PROVIDER_STATE, NOW.minusSeconds(1));
        var renewed = row(due.id(), Sandbox.Status.READY, PROVIDER_STATE, NOW.plusSeconds(3_600));
        when(store.findById(due.id())).thenReturn(Mono.just(renewed));
        stubLease(due.id());

        StepVerifier.create(sandboxes.expireDue(due))
                .assertNext(result -> assertThat(result.expiresAt()).isEqualTo(renewed.expiresAt()))
                .verifyComplete();

        verifyNoInteractions(gateways, gateway, events, audits);
        verify(store, never()).markExpired(any(), any());
    }

    @Test
    void unconfiguredProviderKeepsTheDueSandboxForRetry() {
        var due = row(Sandbox.Status.READY, PROVIDER_STATE, NOW.minusSeconds(1));
        when(store.findById(due.id())).thenReturn(Mono.just(due));
        when(gateways.find("agentrun")).thenReturn(Optional.of(gateway));
        when(gateway.configured()).thenReturn(false);
        stubLease(due.id());

        StepVerifier.create(sandboxes.expireDue(due))
                .assertNext(result -> assertThat(result.status()).isEqualTo(Sandbox.Status.READY))
                .verifyComplete();

        verify(gateway, never()).destroy(any(), any());
        verify(store, never()).markExpired(any(), any());
        verifyNoInteractions(events, audits);
    }

    @Test
    void providerDestroyFailureKeepsTheDueSandboxForRetry() {
        var due = row(Sandbox.Status.READY, PROVIDER_STATE, NOW.minusSeconds(1));
        when(store.findById(due.id())).thenReturn(Mono.just(due));
        stubConfiguredGateway();
        stubLease(due.id());
        when(gateway.destroy(due.id(), PROVIDER_STATE))
                .thenReturn(Mono.error(new IllegalStateException("provider unavailable")));

        StepVerifier.create(sandboxes.expireDue(due))
                .assertNext(result -> assertThat(result.status()).isEqualTo(Sandbox.Status.READY))
                .verifyComplete();

        verify(store, never()).markExpired(any(), any());
        verifyNoInteractions(events, audits);
    }

    @Test
    void repeatedExpiryProcessingDestroysAndRecordsOnlyOnce() {
        var due = row(Sandbox.Status.READY, PROVIDER_STATE, NOW.minusSeconds(1));
        var expired = row(due.id(), Sandbox.Status.EXPIRED, PROVIDER_STATE, NOW.minusSeconds(1));
        var current = new AtomicReference<>(due);
        var destroyed = new AtomicInteger();
        when(store.findById(due.id())).thenAnswer(invocation -> Mono.just(current.get()));
        stubConfiguredGateway();
        stubLease(due.id());
        when(gateway.destroy(due.id(), PROVIDER_STATE)).thenAnswer(invocation -> {
            destroyed.incrementAndGet();
            return Mono.empty();
        });
        when(store.markExpired(due.id(), NOW)).thenAnswer(invocation -> {
            current.set(expired);
            return Mono.just(expired);
        });
        when(events.publish(any(), any(), any())).thenReturn(Mono.empty());

        sandboxes.expireDue(due).block();
        sandboxes.expireDue(due).block();

        assertThat(destroyed).hasValue(1);
        verify(store, times(1)).markExpired(due.id(), NOW);
        verify(events, times(1)).publish(eq(due.id()), eq(SandboxEvents.EXPIRED), any());
        verify(audits, times(1)).expired(any());
    }

    @Test
    void expiresAStoppedSandboxAtTheDeadlineSoAutoPauseCannotBypassRetention() {
        var paused = row(Sandbox.Status.STOPPED, PROVIDER_STATE, NOW.minusSeconds(1));
        var expired = row(paused.id(), Sandbox.Status.EXPIRED, PROVIDER_STATE, NOW.minusSeconds(1));
        when(store.findById(paused.id())).thenReturn(Mono.just(paused));
        stubConfiguredGateway();
        stubLease(paused.id());
        when(gateway.destroy(paused.id(), PROVIDER_STATE)).thenReturn(Mono.empty());
        when(store.markExpired(paused.id(), NOW)).thenReturn(Mono.just(expired));
        when(events.publish(any(), any(), any())).thenReturn(Mono.empty());

        StepVerifier.create(sandboxes.expireDue(paused))
                .assertNext(result -> assertThat(result.status()).isEqualTo(Sandbox.Status.EXPIRED))
                .verifyComplete();

        verify(gateway).destroy(paused.id(), PROVIDER_STATE);
        verify(store).markExpired(paused.id(), NOW);
        verify(audits).expired(argThat(sandbox -> sandbox.id().equals(paused.id())));
    }

    @Test
    void expiresASandboxWithoutProviderStateWithoutCallingAProvider() {
        var due = row(Sandbox.Status.REQUESTED, "{}", NOW.minusSeconds(1));
        var expired = row(due.id(), Sandbox.Status.EXPIRED, "{}", NOW.minusSeconds(1));
        when(store.findById(due.id())).thenReturn(Mono.just(due));
        stubLease(due.id());
        when(store.markExpired(due.id(), NOW)).thenReturn(Mono.just(expired));
        when(events.publish(any(), any(), any())).thenReturn(Mono.empty());

        StepVerifier.create(sandboxes.expireDue(due))
                .assertNext(result -> assertThat(result.status()).isEqualTo(Sandbox.Status.EXPIRED))
                .verifyComplete();

        verifyNoInteractions(gateways, gateway);
        verify(store).markExpired(due.id(), NOW);
        verify(audits).expired(argThat(sandbox -> sandbox.id().equals(due.id())));
    }

    @ParameterizedTest
    @EnumSource(
            value = Sandbox.Status.class,
            names = {"EXPIRED", "FAILED", "CANCELLED"})
    void skipsSandboxesThatAlreadyReachedATerminalState(Sandbox.Status status) {
        var terminal = row(status, PROVIDER_STATE, NOW.minusSeconds(1));

        StepVerifier.create(sandboxes.expireDue(terminal))
                .assertNext(result -> assertThat(result).isSameAs(terminal))
                .verifyComplete();

        verifyNoInteractions(store, leases, gateways, gateway, events, audits);
    }

    private void stubConfiguredGateway() {
        when(gateways.find("agentrun")).thenReturn(Optional.of(gateway));
        when(gateway.configured()).thenReturn(true);
    }

    private void stubLease(UUID sandboxId) {
        when(leases.acquire(sandboxId))
                .thenReturn(Mono.just(new TokenLease("lock", "token", Duration.ofMinutes(1))));
        when(leases.release(any())).thenReturn(Mono.just(LeaseResult.APPLIED));
    }

    private static SandboxStore.SessionRow row(
            Sandbox.Status status, String providerState, Instant expiresAt) {
        return row(UUID.randomUUID(), status, providerState, expiresAt);
    }

    private static SandboxStore.SessionRow row(
            UUID id, Sandbox.Status status, String providerState, Instant expiresAt) {
        return new SandboxStore.SessionRow(
                id,
                "alice",
                "workspace-a",
                SESSION_ID,
                null,
                "agentrun",
                "default-template",
                "cn-shanghai",
                status,
                WORKSPACE_ROOT,
                "provider-sandbox-1",
                providerState,
                expiresAt,
                NOW,
                NOW.minusSeconds(3_600),
                status == Sandbox.Status.REQUESTED ? null : NOW.minusSeconds(3_500),
                status == Sandbox.Status.STOPPED || status == Sandbox.Status.CANCELLED
                        ? NOW.minusSeconds(60)
                        : null,
                null,
                null);
    }
}
