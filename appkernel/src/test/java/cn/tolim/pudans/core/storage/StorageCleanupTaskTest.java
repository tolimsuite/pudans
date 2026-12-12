package cn.tolim.pudans.core.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Arrays;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import cn.tolim.pudans.contract.storage.StorageFile;
import cn.tolim.pudans.extension.contract.Metadata;
import cn.tolim.pudans.infra.properties.PudansProperties;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class StorageCleanupTaskTest {

    @Mock
    FileRecords fileRecords;

    @Mock
    Uploads uploads;

    @Mock
    StorageTransfer storageTransfer;

    @Test
    void abortsExpiredUploadsAndPurgesExpiredTrash() {
        var task = new StorageCleanupTask(fileRecords, uploads, storageTransfer, new PudansProperties());
        when(fileRecords.listExpiredUploads(any(Instant.class), eq(100)))
                .thenReturn(Flux.just(file("upload-1")));
        when(fileRecords.listExpiredTrash(any(Instant.class), eq(100)))
                .thenReturn(Flux.just(file("trash-1")));
        when(uploads.abort("upload-1")).thenReturn(Mono.empty());
        when(storageTransfer.purge("trash-1")).thenReturn(Mono.empty());

        task.cleanup().block();

        verify(uploads).abort("upload-1");
        verify(storageTransfer).purge("trash-1");
    }

    @Test
    void sweepsLocalArtifactsAgainstActiveUploads() {
        var task = new StorageCleanupTask(fileRecords, uploads, storageTransfer, new PudansProperties());
        when(fileRecords.listUploadingNames()).thenReturn(Flux.just("upload-1"));
        when(uploads.cleanupLocalArtifacts(anySet(), any(Instant.class))).thenReturn(Mono.empty());

        task.sweepLocalArtifacts().block();

        verify(uploads).cleanupLocalArtifacts(eq(Set.of("upload-1")), any(Instant.class));
    }

    // 构造期扫描拿不到 Scheme，启动清理必须挂在就绪事件上
    @Test
    void startsCleanupOnlyAfterApplicationReady() {
        var listeners = Arrays.stream(StorageCleanupTask.class.getDeclaredMethods())
                .filter(method -> method.isAnnotationPresent(EventListener.class))
                .filter(method -> Arrays.asList(method.getAnnotation(EventListener.class).value())
                        .contains(ApplicationReadyEvent.class))
                .toList();

        assertThat(listeners).hasSize(1);
    }

    private static StorageFile file(String name) {
        var file = new StorageFile();
        var metadata = new Metadata();
        metadata.setName(name);
        file.setMetadata(metadata);
        return file;
    }
}
