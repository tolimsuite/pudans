package cn.tolim.pudans.core.creation.content;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.creation.CreationValues;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.data.redis.core.ReactiveValueOperations;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

class WorkInteractionGuardTest {

    private static final Duration RATE_WINDOW = Duration.ofMinutes(1);

    private static final Duration SHARE_WINDOW = Duration.ofSeconds(60);

    private final ReactiveStringRedisTemplate redisTemplate = mock(ReactiveStringRedisTemplate.class);

    @SuppressWarnings("unchecked")
    private final ReactiveValueOperations<String, String> valueOperations =
            mock(ReactiveValueOperations.class);

    private WorkInteractionGuard guard;

    @BeforeEach
    void setUp() {
        guard = new WorkInteractionGuard(redisTemplate);
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
    }

    @Test
    void allowsTenInteractionsPerWindowAndRejectsTheEleventh() {
        var key = "creation:work:interaction:rate:alice:like";
        when(valueOperations.increment(key))
                .thenReturn(
                        Mono.just(1L),
                        Mono.just(2L),
                        Mono.just(3L),
                        Mono.just(4L),
                        Mono.just(5L),
                        Mono.just(6L),
                        Mono.just(7L),
                        Mono.just(8L),
                        Mono.just(9L),
                        Mono.just(10L),
                        Mono.just(11L));
        when(redisTemplate.expire(key, RATE_WINDOW)).thenReturn(Mono.just(true));

        for (var index = 0; index < 10; index++) {
            assertThat(guard.allowInteraction("alice", CreationValues.INTERACTION_LIKE).block())
                    .isTrue();
        }
        assertThat(guard.allowInteraction("alice", CreationValues.INTERACTION_LIKE).block())
                .isFalse();
        verify(redisTemplate, times(1)).expire(key, RATE_WINDOW);
    }

    @Test
    void allowsInteractionsWhenRedisIsUnavailable() {
        when(valueOperations.increment(anyString()))
                .thenReturn(Mono.error(new IllegalStateException("redis down")));

        StepVerifier.create(guard.allowInteraction("alice", CreationValues.INTERACTION_LIKE))
                .expectNext(true)
                .verifyComplete();
    }

    @Test
    void claimsShareOnceWithinItsWindow() {
        var workId = UUID.randomUUID();
        var key = "creation:work:share:" + workId + ":alice";
        when(valueOperations.setIfAbsent(eq(key), eq("1"), eq(SHARE_WINDOW)))
                .thenReturn(Mono.just(true), Mono.just(false));

        assertThat(guard.claimShare(workId, "alice").block()).isTrue();
        assertThat(guard.claimShare(workId, "alice").block()).isFalse();
    }

    @Test
    void allowsSharesWhenRedisIsUnavailable() {
        when(valueOperations.setIfAbsent(anyString(), anyString(), any(Duration.class)))
                .thenReturn(Mono.error(new IllegalStateException("redis down")));

        StepVerifier.create(guard.claimShare(UUID.randomUUID(), "alice"))
                .expectNext(true)
                .verifyComplete();
    }
}
