package cn.tolim.pudans.core.creation.content;

import cn.tolim.pudans.core.storage.StorageTransfer;
import cn.tolim.pudans.core.storage.download.DownloadUrl;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class StorageDownloadUrlCache {

    private static final Duration SAFETY = Duration.ofSeconds(30);

    private final StorageTransfer storageTransfer;

    private final ConcurrentHashMap<String, CachedUrl> cached = new ConcurrentHashMap<>();

    private final ConcurrentHashMap<String, Mono<DownloadUrl>> inFlight = new ConcurrentHashMap<>();

    private Clock clock = Clock.systemUTC();

    // 同文件只保留一个签名行程，命中未过期地址时直接复用。
    public Mono<DownloadUrl> get(String fileId) {
        var current = cached.get(fileId);
        if (current != null && current.expiresAt().isAfter(now().plus(SAFETY))) {
            return Mono.just(current.url());
        }
        return inFlight.computeIfAbsent(
                fileId,
                key -> storageTransfer
                        .downloadUrl(key, null)
                        .doOnNext(url -> cached.put(key, new CachedUrl(url, url.expiresAt())))
                        .doFinally(signal -> inFlight.remove(key))
                        .cache());
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }

    private Instant now() {
        return clock.instant();
    }

    private record CachedUrl(DownloadUrl url, Instant expiresAt) {}
}
