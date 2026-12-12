package cn.tolim.pudans.core.ai.catalog;

import cn.tolim.pudans.contract.ai.dto.AiCreationCatalog;
import cn.tolim.pudans.contract.creation.GenerationTask;
import cn.tolim.pudans.infra.utils.Digests;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import tools.jackson.databind.json.JsonMapper;

@Component
public class AiCreationCatalogCache {

    private static final Duration DEFAULT_TTL = Duration.ofSeconds(60);

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final ConcurrentHashMap<String, Entry> entries = new ConcurrentHashMap<>();

    private final Duration ttl;

    private final Clock clock;

    @Autowired
    public AiCreationCatalogCache() {
        this(DEFAULT_TTL, Clock.systemUTC());
    }

    public AiCreationCatalogCache(Duration ttl, Clock clock) {
        this.ttl = ttl;
        this.clock = clock;
    }

    // 同一工作区和模式并发请求共享一次目录计算。
    public Mono<CachedCatalog> get(
            String workspaceId,
            GenerationTask.Operation mode,
            Supplier<Mono<AiCreationCatalog>> loader) {
        var key = key(workspaceId, mode);
        var current = entries.get(key);
        if (valid(current)) {
            return current.value();
        }
        return Mono.defer(() -> {
            var reused = entries.get(key);
            if (valid(reused)) {
                return reused.value();
            }
            var created = new java.util.concurrent.atomic.AtomicReference<Entry>();
            entries.compute(key, (ignored, previous) -> {
                if (valid(previous)) {
                    created.set(previous);
                    return previous;
                }
                var mono = loader
                        .get()
                        .map(catalog -> new CachedCatalog(catalog, etag(catalog)))
                        .cache();
                var entry = new Entry(mono, clock.instant().plus(ttl));
                created.set(entry);
                return entry;
            });
            var entry = created.get();
            return entry
                    .value()
                    .doOnError(error -> entries.remove(key, entry));
        });
    }

    public static boolean matches(String header, String etag) {
        return header != null
                && Arrays.stream(header.split(","))
                        .map(String::trim)
                        .anyMatch(value -> "*".equals(value)
                                || etag.equals(value)
                                || ("W/" + etag).equals(value));
    }

    private boolean valid(Entry entry) {
        return entry != null && entry.expiresAt().isAfter(clock.instant());
    }

    private static String key(String workspaceId, GenerationTask.Operation mode) {
        return (workspaceId == null ? "" : workspaceId) + ":" + (mode == null ? "*" : mode.getCode());
    }

    private static String etag(AiCreationCatalog catalog) {
        return "\"" + Digests.sha256Hex(JSON.writeValueAsString(catalog)) + "\"";
    }

    public record CachedCatalog(AiCreationCatalog catalog, String etag) {}

    private record Entry(Mono<CachedCatalog> value, Instant expiresAt) {}
}
