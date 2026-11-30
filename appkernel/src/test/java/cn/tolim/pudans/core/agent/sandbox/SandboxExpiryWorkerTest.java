package cn.tolim.pudans.core.agent.sandbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.Sandbox;
import cn.tolim.pudans.infra.r2dbc.agent.sandbox.SandboxStore;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Sinks;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class SandboxExpiryWorkerTest {

    private static final Instant NOW = Instant.parse("2026-11-25T08:00:00Z");

    @Mock
    SandboxStore store;

    @Mock
    Sandboxes sandboxes;

    @Test
    void doesNothingWhenNoSandboxesAreDue() {
        when(store.listDue(NOW, SandboxExpiryWorker.BATCH_SIZE)).thenReturn(Flux.empty());

        StepVerifier.create(worker().scan()).verifyComplete();

        verify(store).listDue(NOW, SandboxExpiryWorker.BATCH_SIZE);
        verifyNoInteractions(sandboxes);
    }

    @Test
    void scansDueSandboxesInOrderAndContinuesAfterOneFailure() {
        var first = row();
        var second = row();
        when(store.listDue(NOW, SandboxExpiryWorker.BATCH_SIZE))
                .thenReturn(Flux.just(first, second));
        when(sandboxes.expireDue(first))
                .thenReturn(Mono.error(new IllegalStateException("provider unavailable")));
        when(sandboxes.expireDue(second)).thenReturn(Mono.just(second));
        var worker = worker();

        StepVerifier.create(worker.scan()).verifyComplete();

        InOrder order = inOrder(store, sandboxes);
        order.verify(store).listDue(NOW, SandboxExpiryWorker.BATCH_SIZE);
        order.verify(sandboxes).expireDue(first);
        order.verify(sandboxes).expireDue(second);
    }

    @Test
    void skipsAScheduledScanWhileThePreviousScanIsStillRunning() throws InterruptedException {
        Sinks.Many<SandboxStore.SessionRow> due = Sinks.many().unicast().onBackpressureBuffer();
        var subscribed = new CountDownLatch(1);
        var completed = new CountDownLatch(1);
        when(store.listDue(NOW, SandboxExpiryWorker.BATCH_SIZE))
                .thenReturn(due.asFlux()
                        .doOnSubscribe(ignored -> subscribed.countDown())
                        .doOnComplete(completed::countDown));
        var worker = worker();

        worker.schedule();
        assertThat(subscribed.await(5, TimeUnit.SECONDS)).isTrue();
        worker.schedule();
        worker.schedule();

        verify(store, times(1)).listDue(NOW, SandboxExpiryWorker.BATCH_SIZE);

        due.tryEmitComplete();
        assertThat(completed.await(5, TimeUnit.SECONDS)).isTrue();
    }

    private SandboxExpiryWorker worker() {
        var worker = new SandboxExpiryWorker(store, sandboxes);
        worker.setClock(Clock.fixed(NOW, ZoneOffset.UTC));
        return worker;
    }

    private static SandboxStore.SessionRow row() {
        return new SandboxStore.SessionRow(
                UUID.randomUUID(),
                "alice",
                "workspace-a",
                UUID.randomUUID(),
                null,
                "agentrun",
                "sandbox-template",
                null,
                Sandbox.Status.READY,
                "/home/pudans/workspace",
                null,
                "{}",
                NOW.minusSeconds(60),
                NOW,
                NOW.minusSeconds(3_600),
                NOW.minusSeconds(3_500),
                null,
                null,
                null);
    }
}
