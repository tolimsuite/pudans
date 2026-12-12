package cn.tolim.pudans.core.creation.content;

import cn.tolim.pudans.contract.creation.Work;
import cn.tolim.pudans.infra.r2dbc.creation.InteractionRepository;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Duration;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

@Slf4j
@Component
@RequiredArgsConstructor
public class WorkViewCounters {

    private static final Duration VIEW_WINDOW = Duration.ofHours(24);

    private final ReactiveStringRedisTemplate redisTemplate;

    private final InteractionRepository interactions;

    // 只有公开已发布且非作者的浏览才进入 UV 计数。
    public Mono<Long> record(RequestIdentity identity, Work work, Instant now) {
        if (!ContentVisibility.isPublicPublished(
                        work.status(), work.visibility(), work.publishedAt())
                || identity.ownerId().equals(work.ownerId())) {
            return Mono.just(work.viewCount());
        }
        return claim(WorkInteractionKeys.view(work.id(), identity.ownerId()))
                .flatMap(unique -> unique
                        ? interactions
                                .recordView(
                                        work.id(),
                                        identity.ownerId(),
                                        identity.workspaceId(),
                                        now)
                                .switchIfEmpty(Mono.just(work.viewCount()))
                        : Mono.just(work.viewCount()));
    }

    // Redis 异常时宁可少计也不重复计数。
    private Mono<Boolean> claim(String key) {
        return redisTemplate
                .opsForValue()
                .setIfAbsent(key, "1", VIEW_WINDOW)
                .onErrorResume(error -> {
                    log.warn("作品浏览去重 Redis 不可用，跳过计数：key={}", key, error);
                    return Mono.just(false);
                })
                .defaultIfEmpty(false);
    }
}
