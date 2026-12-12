package cn.tolim.pudans.core.ai.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import cn.tolim.pudans.contract.ai.dto.AiCreationCatalog;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

class AiCreationCatalogCacheTest {

    private static final Instant START = Instant.parse("2026-12-12T00:00:00Z");

    @Test
    void computesOnceForConcurrentRequests() {
        var calls = new AtomicInteger();
        var cache = new AiCreationCatalogCache(Duration.ofSeconds(60), Clock.fixed(START, ZoneOffset.UTC));
        var first = cache.get("workspace-a", null, () -> Mono.fromSupplier(() -> {
                    calls.incrementAndGet();
                    return new AiCreationCatalog(List.of());
                })
                .delayElement(Duration.ofMillis(50)));
        var second = cache.get("workspace-a", null, () -> Mono.fromSupplier(() -> {
                    calls.incrementAndGet();
                    return new AiCreationCatalog(List.of());
                })
                .delayElement(Duration.ofMillis(50)));

        StepVerifier.create(Mono.zip(first, second))
                .assertNext(tuple -> assertThat(tuple.getT1().catalog().mediaModes()).isEmpty())
                .verifyComplete();
        assertThat(calls).hasValue(1);
    }

    @Test
    void recomputesAfterTheTtlExpires() {
        var clock = new MutableClock(START);
        var calls = new AtomicInteger();
        var cache = new AiCreationCatalogCache(Duration.ofSeconds(60), clock);
        cache.get("workspace-a", null, () -> Mono.fromSupplier(() -> {
                    calls.incrementAndGet();
                    return new AiCreationCatalog(List.of());
                }))
                .block();

        clock.advance(Duration.ofSeconds(61));
        cache.get("workspace-a", null, () -> Mono.fromSupplier(() -> {
                    calls.incrementAndGet();
                    return new AiCreationCatalog(List.of());
                }))
                .block();

        assertThat(calls).hasValue(2);
    }

    private static final class MutableClock extends Clock {

        private Instant instant;

        private MutableClock(Instant instant) {
            this.instant = instant;
        }

        void advance(Duration duration) {
            instant = instant.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
