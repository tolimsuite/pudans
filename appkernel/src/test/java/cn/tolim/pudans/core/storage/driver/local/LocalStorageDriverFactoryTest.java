package cn.tolim.pudans.core.storage.driver.local;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.buffer.DefaultDataBufferFactory;
import cn.tolim.pudans.contract.storage.StoragePolicy;
import cn.tolim.pudans.contract.storage.StoragePolicyType;
import cn.tolim.pudans.core.storage.driver.ResolvedStoragePolicy;
import cn.tolim.pudans.core.storage.driver.StoragePutRequest;
import cn.tolim.pudans.infra.properties.PudansProperties;
import reactor.core.publisher.Flux;

class LocalStorageDriverFactoryTest {

    @TempDir
    Path workDir;

    @Test
    void declaresTheLocalStorageType() {
        var descriptors = new LocalStorageDriverFactory(properties()).descriptors();

        assertThat(descriptors).singleElement().satisfies(descriptor -> {
            assertThat(descriptor.type()).isEqualTo(StoragePolicyType.LOCAL);
            assertThat(descriptor.credentialsRequired()).isFalse();
        });
    }

    @Test
    void writesUnderTheConfiguredWorkDir() {
        var driver = new LocalStorageDriverFactory(properties()).create(resolvedPolicy());
        var content = "work-dir".getBytes(StandardCharsets.UTF_8);

        driver.put(request("creation/result.bin", content)).block();

        assertThat(Files.exists(workDir.resolve("creation/result.bin"))).isTrue();
    }

    private PudansProperties properties() {
        var properties = new PudansProperties();
        properties.setWorkDir(workDir);
        return properties;
    }

    private static ResolvedStoragePolicy resolvedPolicy() {
        var policy = new StoragePolicy();
        policy.getSpec().setDisplayName("local");
        policy.getSpec().setType(StoragePolicyType.LOCAL);
        policy.getSpec().setMaxSize(1024);
        return new ResolvedStoragePolicy(policy, policy.getSpec().getCredentials());
    }

    private static StoragePutRequest request(String key, byte[] content) {
        var buffer = DefaultDataBufferFactory.sharedInstance.wrap(ByteBuffer.wrap(content));
        return new StoragePutRequest(key, content.length, "application/octet-stream", Flux.just(buffer), false);
    }
}
