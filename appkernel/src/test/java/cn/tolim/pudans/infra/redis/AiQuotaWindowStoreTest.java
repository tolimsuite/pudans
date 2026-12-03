package cn.tolim.pudans.infra.redis;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.ArgumentMatchers;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import reactor.core.publisher.Flux;

@ExtendWith(MockitoExtension.class)
class AiQuotaWindowStoreTest {

    private static final Instant BUCKET_AT = Instant.parse("2026-12-01T00:00:00Z");

    private static final Instant WEEK_START = Instant.parse("2026-11-27T00:00:00Z");

    private static final UUID RESERVATION_ID =
            UUID.fromString("00000000-0000-0000-0000-000000000010");

    @Mock
    private ReactiveStringRedisTemplate redisTemplate;

    private AiQuotaWindowStore store;

    @BeforeEach
    void setUp() {
        store = new AiQuotaWindowStore(redisTemplate);
    }

    @Test
    void serializesEveryReserveArgumentAsAString() {
        when(redisTemplate.execute(
                        ArgumentMatchers.<RedisScript<Long>>argThat(script -> script
                                .getScriptAsString()
                                .contains("ZADD")),
                        anyList(),
                        argThat((List<?> args) -> args.stream().allMatch(String.class::isInstance))))
                .thenReturn(Flux.just(1L));

        var result = store.reserve(
                        scope(),
                        new AiQuotaWindowStore.Limit(BigDecimal.valueOf(1000), 100, 50),
                        new AiQuotaWindowStore.Limit(BigDecimal.valueOf(5000), 500, 200),
                        new AiQuotaWindowStore.Amount(BigDecimal.ZERO, 0, 0),
                        new AiQuotaWindowStore.Amount(BigDecimal.ZERO, 0, 0),
                        new AiQuotaWindowStore.Amount(BigDecimal.ONE, 1, 1),
                        RESERVATION_ID)
                .block();

        assertThat(result).isEqualTo(AiQuotaWindowStore.ReservationResult.RESERVED);
        var args = reserveArgs();
        assertThat(args).hasSize(22);
        assertThat(args.get(3)).isEqualTo("10000");
        assertThat(args.get(4)).isEqualTo("1");
        assertThat(args.get(5)).isEqualTo("1");
        assertThat(args.get(18)).isEqualTo(RESERVATION_ID.toString());
        assertThat(args.get(19)).isEqualTo("10000,1,1");
    }

    @Test
    void mapsARejectedReservationToInsufficient() {
        when(redisTemplate.execute(
                        ArgumentMatchers.<RedisScript<Long>>any(), anyList(), anyList()))
                .thenReturn(Flux.just(0L));

        var result = store.reserve(
                        scope(),
                        new AiQuotaWindowStore.Limit(BigDecimal.valueOf(1000), 100, 50),
                        new AiQuotaWindowStore.Limit(BigDecimal.valueOf(5000), 500, 200),
                        new AiQuotaWindowStore.Amount(BigDecimal.ZERO, 0, 0),
                        new AiQuotaWindowStore.Amount(BigDecimal.ZERO, 0, 0),
                        new AiQuotaWindowStore.Amount(BigDecimal.ONE, 1, 1),
                        RESERVATION_ID)
                .block();

        assertThat(result).isEqualTo(AiQuotaWindowStore.ReservationResult.INSUFFICIENT);
    }

    @Test
    void releasesWithOnlyTheReservationIdAsAStringArgument() {
        when(redisTemplate.execute(
                        ArgumentMatchers.<RedisScript<Long>>argThat(script -> script
                                .getScriptAsString()
                                .contains("ZREM")),
                        anyList(),
                        anyList()))
                .thenReturn(Flux.just(1L));

        store.release(scope(), RESERVATION_ID).block();

        var args = reserveArgs();
        assertThat(args).containsExactly(RESERVATION_ID.toString());
        assertThat(args).allSatisfy(argument -> assertThat(argument).isInstanceOf(String.class));
    }

    @SuppressWarnings("unchecked")
    private List<Object> reserveArgs() {
        var captor = ArgumentCaptor.forClass(List.class);
        verify(redisTemplate).execute(ArgumentMatchers.<RedisScript<Long>>any(), anyList(), captor.capture());
        return captor.getValue();
    }

    private static AiQuotaWindowStore.Scope scope() {
        return new AiQuotaWindowStore.Scope("user", "alice", BUCKET_AT, WEEK_START);
    }
}
