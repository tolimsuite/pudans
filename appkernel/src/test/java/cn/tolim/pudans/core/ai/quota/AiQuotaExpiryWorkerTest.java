package cn.tolim.pudans.core.ai.quota;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.AiQuotaReservation;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Sinks;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class AiQuotaExpiryWorkerTest {

    private static final Instant NOW = Instant.parse("2026-11-25T08:00:00Z");

    @Mock
    AiQuotas quotas;

    @Test
    void scansExpiredOrphansInOneBatch() {
        when(quotas.reclaimExpired(AiQuotaExpiryWorker.BATCH_SIZE))
                .thenReturn(Flux.just(reservation()));

        StepVerifier.create(new AiQuotaExpiryWorker(quotas).scan()).verifyComplete();

        verify(quotas).reclaimExpired(AiQuotaExpiryWorker.BATCH_SIZE);
    }

    @Test
    void skipsAScheduledScanWhileThePreviousScanIsStillRunning() throws InterruptedException {
        Sinks.Many<AiQuotaReservation> reclaiming = Sinks.many().unicast().onBackpressureBuffer();
        var subscribed = new CountDownLatch(1);
        var completed = new CountDownLatch(1);
        when(quotas.reclaimExpired(AiQuotaExpiryWorker.BATCH_SIZE))
                .thenReturn(reclaiming
                        .asFlux()
                        .doOnSubscribe(ignored -> subscribed.countDown())
                        .doOnComplete(completed::countDown));
        var worker = new AiQuotaExpiryWorker(quotas);

        worker.schedule();
        assertThat(subscribed.await(5, TimeUnit.SECONDS)).isTrue();
        worker.schedule();
        worker.schedule();

        verify(quotas, times(1)).reclaimExpired(AiQuotaExpiryWorker.BATCH_SIZE);

        reclaiming.tryEmitComplete();
        assertThat(completed.await(5, TimeUnit.SECONDS)).isTrue();
    }

    @Test
    void propagatesAFailedSweepToTheScheduledEntryPoint() {
        when(quotas.reclaimExpired(AiQuotaExpiryWorker.BATCH_SIZE))
                .thenReturn(Flux.error(new IllegalStateException("database unavailable")));

        StepVerifier.create(new AiQuotaExpiryWorker(quotas).scan())
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOf(IllegalStateException.class)
                        .hasMessage("database unavailable"))
                .verify();
    }

    private static AiQuotaReservation reservation() {
        return new AiQuotaReservation(
                UUID.randomUUID(),
                "user",
                "alice",
                UUID.randomUUID(),
                null,
                null,
                BigDecimal.TEN,
                BigDecimal.ZERO,
                0,
                0,
                0,
                0,
                NOW,
                NOW.minusSeconds(86_400),
                "released",
                "reserve-1",
                NOW,
                NOW.minusSeconds(900),
                null);
    }
}
