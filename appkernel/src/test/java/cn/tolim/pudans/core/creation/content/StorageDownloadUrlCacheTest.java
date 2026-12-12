package cn.tolim.pudans.core.creation.content;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.core.storage.StorageTransfer;
import cn.tolim.pudans.core.storage.download.DownloadUrl;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

class StorageDownloadUrlCacheTest {

    private static final Instant NOW = Instant.parse("2026-11-25T08:00:00Z");

    private final StorageTransfer storageTransfer = mock(StorageTransfer.class);

    private StorageDownloadUrlCache cache;

    @BeforeEach
    void setUp() {
        cache = new StorageDownloadUrlCache(storageTransfer);
        cache.setClock(Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void reusesTheSameSignedUrlBeforeItExpires() {
        when(storageTransfer.downloadUrl("file-1", null))
                .thenReturn(Mono.just(new DownloadUrl("https://storage.example/file-1", NOW.plusSeconds(300))));

        StepVerifier.create(cache.get("file-1"))
                .assertNext(url -> assertThat(url.url()).isEqualTo("https://storage.example/file-1"))
                .verifyComplete();
        StepVerifier.create(cache.get("file-1"))
                .assertNext(url -> assertThat(url.url()).isEqualTo("https://storage.example/file-1"))
                .verifyComplete();

        verify(storageTransfer, times(1)).downloadUrl("file-1", null);
    }

    @Test
    void reSignsAfterTheCachedUrlExpires() {
        when(storageTransfer.downloadUrl("file-2", null))
                .thenReturn(
                        Mono.just(new DownloadUrl("https://storage.example/old", NOW.plusSeconds(60))),
                        Mono.just(new DownloadUrl("https://storage.example/new", NOW.plusSeconds(600))));

        cache.get("file-2").block();
        cache.setClock(Clock.fixed(NOW.plusSeconds(120), ZoneOffset.UTC));

        StepVerifier.create(cache.get("file-2"))
                .assertNext(url -> assertThat(url.url()).isEqualTo("https://storage.example/new"))
                .verifyComplete();
        verify(storageTransfer, times(2)).downloadUrl("file-2", null);
    }

    @Test
    void sharesOneInFlightSignatureForConcurrentReaders() {
        when(storageTransfer.downloadUrl("file-3", null))
                .thenReturn(Mono.just(new DownloadUrl("https://storage.example/file-3", NOW.plusSeconds(300))));

        StepVerifier.create(Mono.zip(cache.get("file-3"), cache.get("file-3")))
                .assertNext(tuple -> {
                    assertThat(tuple.getT1().url()).isEqualTo("https://storage.example/file-3");
                    assertThat(tuple.getT2().url()).isEqualTo("https://storage.example/file-3");
                })
                .verifyComplete();

        verify(storageTransfer, times(1)).downloadUrl("file-3", null);
    }
}
