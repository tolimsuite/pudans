package cn.tolim.pudans.core.creation.content;

import java.time.Duration;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

@Slf4j
@Component
@RequiredArgsConstructor
public class WorkInteractionGuard {

    private static final Duration RATE_WINDOW = Duration.ofMinutes(1);

    private static final Duration SHARE_WINDOW = Duration.ofSeconds(60);

    private static final long RATE_LIMIT = 10;

    private final ReactiveStringRedisTemplate redisTemplate;

    // 点赞和收藏共用用户级滑窗计数，取消也计入次数。
    public Mono<Boolean> allowInteraction(String ownerId, String interaction) {
        var key = WorkInteractionKeys.interactionRate(ownerId, interaction);
        return redisTemplate
                .opsForValue()
                .increment(key)
                .flatMap(count -> count == 1
                        ? redisTemplate.expire(key, RATE_WINDOW).thenReturn(count)
                        : Mono.just(count))
                .map(count -> count <= RATE_LIMIT)
                .onErrorResume(error -> {
                    log.warn("作品互动限频 Redis 不可用，放行请求：key={}", key, error);
                    return Mono.just(true);
                })
                .defaultIfEmpty(true);
    }

    // 分享去重只影响计数，Redis 失败时放行。
    public Mono<Boolean> claimShare(UUID workId, String ownerId) {
        var key = WorkInteractionKeys.share(workId, ownerId);
        return redisTemplate
                .opsForValue()
                .setIfAbsent(key, "1", SHARE_WINDOW)
                .onErrorResume(error -> {
                    log.warn("作品分享去重 Redis 不可用，放行计数：key={}", key, error);
                    return Mono.just(true);
                })
                .defaultIfEmpty(true);
    }
}
