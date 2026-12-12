package cn.tolim.pudans.core.creation.content;

import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.utils.Digests;
import java.time.Duration;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class PublicShareLimits {

    private static final String KEY_PREFIX = "pudans:creation:public-share:";

    private static final int LIMIT_PER_MINUTE = 120;

    private static final Duration WINDOW = Duration.ofMinutes(2);

    private final ReactiveStringRedisTemplate redisTemplate;

    // 公开分享访问按 token 与客户端地址分桶，窗口内超限直接拒绝。
    public Mono<Void> check(String tokenHash, String clientIp) {
        var bucket = Instant.now().getEpochSecond() / 60;
        var ipHash = Digests.sha256Hex(clientIp == null ? "unknown" : clientIp);
        var key = KEY_PREFIX + tokenHash + ":" + ipHash + ":" + bucket;
        return redisTemplate
                .opsForValue()
                .increment(key)
                .flatMap(count -> count == 1
                        ? redisTemplate.expire(key, WINDOW).thenReturn(count)
                        : Mono.just(count))
                .flatMap(count -> count > LIMIT_PER_MINUTE
                        ? Mono.error(new ApiException(
                                HttpStatus.TOO_MANY_REQUESTS,
                                "public-share-rate-limited",
                                "分享链接访问过于频繁，请稍后再试。"))
                        : Mono.empty());
    }
}
