package cn.tolim.pudans.core.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import cn.tolim.pudans.contract.storage.StorageFile;
import cn.tolim.pudans.contract.storage.StorageFileState;
import cn.tolim.pudans.contract.storage.StoragePolicy;
import cn.tolim.pudans.contract.storage.StoragePolicyType;
import cn.tolim.pudans.extension.contract.Metadata;
import cn.tolim.pudans.infra.contract.ParameterSetting;
import cn.tolim.pudans.infra.cache.ReactiveRedisCacheStore;
import cn.tolim.pudans.core.storage.driver.StorageCapability;
import cn.tolim.pudans.core.storage.driver.StorageDriver;
import cn.tolim.pudans.core.storage.driver.StorageDriverResolver;
import cn.tolim.pudans.core.storage.driver.StorageObject;
import cn.tolim.pudans.core.storage.driver.StorageReadOptions;
import cn.tolim.pudans.core.storage.driver.StorageReadResult;
import cn.tolim.pudans.core.storage.driver.StorageSource;
import cn.tolim.pudans.core.storage.driver.StorageSourceOptions;
import cn.tolim.pudans.infra.setting.ParameterGroups;
import cn.tolim.pudans.core.webhook.OutboundRequestValidator;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class DownloadsTest {

    @Mock
    FileRecords fileRecords;

    @Mock
    StorageDriverResolver driverResolver;

    @Mock
    TransferTokens transferTokens;

    @Mock
    ParameterGroups parameterGroups;

    @Mock
    Policies policies;

    @Mock
    OutboundRequestValidator outboundRequestValidator;

    @Mock
    ReactiveRedisCacheStore cacheStore;

    private Downloads service;

    @BeforeEach
    void setUp() {
        service = new Downloads(
                fileRecords,
                driverResolver,
                transferTokens,
                parameterGroups,
                policies,
                outboundRequestValidator,
                cacheStore);
        lenient().when(cacheStore.get(anyString())).thenReturn(Mono.empty());
        lenient().when(cacheStore.put(anyString(), anyString(), any(Duration.class))).thenReturn(Mono.empty());
    }

    @Test
    void createsADownloadUrl() {
        when(fileRecords.get("file-1")).thenReturn(Mono.just(activeFile()));
        when(parameterGroups.getStorage()).thenReturn(Mono.just(new ParameterSetting.Storage()));
        when(transferTokens.signDownload(eq("file-1"), any(Duration.class))).thenReturn("token");

        var result = service.downloadUrl("file-1", null).block();

        assertThat(result).isNotNull();
        assertThat(result.url()).contains("/storagefiles/file-1/content?token=token");
    }

    @Test
    void reusesACachedDownloadUrl() {
        var cache = new ConcurrentHashMap<String, String>();
        when(cacheStore.get(anyString()))
                .thenAnswer(invocation -> Mono.justOrEmpty(cache.get(invocation.getArgument(0))));
        when(cacheStore.put(anyString(), anyString(), any(Duration.class)))
                .thenAnswer(invocation -> {
                    cache.put(invocation.getArgument(0), invocation.getArgument(1));
                    return Mono.empty();
                });
        when(fileRecords.get("file-1")).thenReturn(Mono.just(activeFile()));
        when(parameterGroups.getStorage()).thenReturn(Mono.just(new ParameterSetting.Storage()));
        when(transferTokens.signDownload(eq("file-1"), any(Duration.class))).thenReturn("token");

        var first = service.downloadUrl("file-1", null).block();
        var second = service.downloadUrl("file-1", null).block();

        assertThat(second).isEqualTo(first);
        verify(transferTokens, times(1)).signDownload(eq("file-1"), any(Duration.class));
    }

    @Test
    void buildsAPresignedSourceUrl() {
        when(fileRecords.get("file-1")).thenReturn(Mono.just(activeFile()));
        when(policies.get("local")).thenReturn(Mono.just(policy(false)));
        var driver = mock(StorageDriver.class);
        when(driverResolver.driver("local")).thenReturn(Mono.just(driver));
        when(driver.capabilities()).thenReturn(java.util.Set.of(StorageCapability.PRESIGNED_SOURCE));
        when(driver.source(eq("uploads/a.txt"), any(StorageSourceOptions.class)))
                .thenReturn(Mono.just(new StorageSource(URI.create("https://example.com/a"), Instant.now(), false)));

        var result = service
                .sourceUrl("file-1", new StorageSourceOptions(true, "a.txt", Duration.ofMinutes(5)))
                .block();

        assertThat(result).isNotNull();
        assertThat(result.url()).hasToString("https://example.com/a");
    }

    @Test
    void reusesACachedPresignedSourceUrl() {
        var cache = new ConcurrentHashMap<String, String>();
        when(cacheStore.get(anyString()))
                .thenAnswer(invocation -> Mono.justOrEmpty(cache.get(invocation.getArgument(0))));
        when(cacheStore.put(anyString(), anyString(), any(Duration.class)))
                .thenAnswer(invocation -> {
                    cache.put(invocation.getArgument(0), invocation.getArgument(1));
                    return Mono.empty();
                });
        when(fileRecords.get("file-1")).thenReturn(Mono.just(activeFile()));
        when(policies.get("local")).thenReturn(Mono.just(policy(false)));
        var driver = mock(StorageDriver.class);
        when(driverResolver.driver("local")).thenReturn(Mono.just(driver));
        when(driver.capabilities()).thenReturn(java.util.Set.of(StorageCapability.PRESIGNED_SOURCE));
        when(driver.source(eq("uploads/a.txt"), any(StorageSourceOptions.class)))
                .thenReturn(Mono.just(new StorageSource(
                        URI.create("https://example.com/a"), Instant.now().plusSeconds(300), false)));
        var options = new StorageSourceOptions(true, "a.txt", Duration.ofMinutes(5));

        var first = service.sourceUrl("file-1", options).block();
        var second = service.sourceUrl("file-1", options).block();

        assertThat(second).isEqualTo(first);
        verify(driver, times(1)).source(eq("uploads/a.txt"), any(StorageSourceOptions.class));
    }

    @Test
    void fallsBackToAPublicTokenUrlWhenPresignedSourceIsUnavailable() {
        when(fileRecords.get("file-1")).thenReturn(Mono.just(activeFile()));
        when(policies.get("local")).thenReturn(Mono.just(policy(true)));
        when(parameterGroups.getStorage()).thenReturn(Mono.just(new ParameterSetting.Storage()));
        when(transferTokens.signDownload(eq("file-1"), any(Duration.class))).thenReturn("token");
        when(parameterGroups.getSite()).thenReturn(Mono.just(site("https://pudans.example.com/")));

        var result = service
                .providerSourceUrl("file-1", new StorageSourceOptions(true, "a.txt", Duration.ofMinutes(5)))
                .block();

        assertThat(result).isNotNull();
        assertThat(result.url())
                .hasToString(
                        "https://pudans.example.com/apis/api.pudans.tolim.cn/v1alpha1/storagefiles/file-1/content?token=token");
        assertThat(result.proxyRequired()).isTrue();
        assertThat(result.expiresAt()).isNotNull();
    }

    @Test
    void keepsTheSitePathPrefixInThePublicTokenUrl() {
        when(fileRecords.get("file-1")).thenReturn(Mono.just(activeFile()));
        when(policies.get("local")).thenReturn(Mono.just(policy(true)));
        when(parameterGroups.getStorage()).thenReturn(Mono.just(new ParameterSetting.Storage()));
        when(transferTokens.signDownload(eq("file-1"), any(Duration.class))).thenReturn("token");
        when(parameterGroups.getSite()).thenReturn(Mono.just(site("https://pudans.example.com/console/")));

        var result = service
                .providerSourceUrl("file-1", new StorageSourceOptions(true, "a.txt", Duration.ofMinutes(5)))
                .block();

        assertThat(result).isNotNull();
        assertThat(result.url()).hasToString(
                "https://pudans.example.com/console/apis/api.pudans.tolim.cn/v1alpha1/storagefiles/file-1/content?token=token");
    }

    @Test
    void returnsEmptyWhenTheConfiguredSiteUrlIsNotPublic() {
        when(fileRecords.get("file-1")).thenReturn(Mono.just(activeFile()));
        when(policies.get("local")).thenReturn(Mono.just(policy(true)));
        when(parameterGroups.getStorage()).thenReturn(Mono.just(new ParameterSetting.Storage()));
        when(transferTokens.signDownload(eq("file-1"), any(Duration.class))).thenReturn("token");
        when(parameterGroups.getSite()).thenReturn(Mono.just(site("http://localhost:3000")));
        doThrow(new IllegalArgumentException("供应商素材地址不允许指向本机。"))
                .when(outboundRequestValidator)
                .validate(anyString(), eq("供应商素材地址"));

        var result = service
                .providerSourceUrl("file-1", new StorageSourceOptions(true, "a.txt", Duration.ofMinutes(5)))
                .block();

        assertThat(result).isNull();
    }

    @Test
    void reusesAPresignedSourceWithoutCheckingTheSiteUrl() {
        when(fileRecords.get("file-1")).thenReturn(Mono.just(activeFile()));
        when(policies.get("local")).thenReturn(Mono.just(policy(false)));
        var driver = mock(StorageDriver.class);
        when(driverResolver.driver("local")).thenReturn(Mono.just(driver));
        when(driver.capabilities()).thenReturn(java.util.Set.of(StorageCapability.PRESIGNED_SOURCE));
        when(driver.source(eq("uploads/a.txt"), any(StorageSourceOptions.class)))
                .thenReturn(Mono.just(new StorageSource(URI.create("https://example.com/a"), Instant.now(), false)));

        var result = service
                .providerSourceUrl("file-1", new StorageSourceOptions(true, "a.txt", Duration.ofMinutes(5)))
                .block();

        assertThat(result).isNotNull();
        assertThat(result.url()).hasToString("https://example.com/a");
        verifyNoInteractions(outboundRequestValidator);
        verify(parameterGroups, org.mockito.Mockito.never()).getSite();
    }

    @Test
    void opensAFile() {
        when(fileRecords.get("file-1")).thenReturn(Mono.just(activeFile()));
        var driver = mock(StorageDriver.class);
        when(driverResolver.driver("local")).thenReturn(Mono.just(driver));
        var expected = new StorageReadResult(
                new StorageObject("uploads/a.txt", 4, Instant.now(), "etag"), 0, 3, 4, Flux.empty());
        when(driver.get(eq("uploads/a.txt"), any(StorageReadOptions.class))).thenReturn(Mono.just(expected));

        var result = service.open("file-1", StorageReadOptions.full()).block();

        assertThat(result).isSameAs(expected);
    }

    private static StorageFile activeFile() {
        var file = new StorageFile();
        var metadata = new Metadata();
        metadata.setName("file-1");
        file.setMetadata(metadata);
        file.getSpec().setPolicy("local");
        file.getSpec().setStorageKey("uploads/a.txt");
        file.getSpec().setState(StorageFileState.ACTIVE);
        return file;
    }

    private static StoragePolicy policy(boolean proxyDownload) {
        var policy = new StoragePolicy();
        var metadata = new Metadata();
        metadata.setName("local");
        policy.setMetadata(metadata);
        policy.getSpec().setDisplayName("local");
        policy.getSpec().setType(StoragePolicyType.LOCAL);
        policy.getSpec().setProxyDownload(proxyDownload);
        return policy;
    }

    private static ParameterSetting.Site site(String siteUrl) {
        var site = new ParameterSetting.Site();
        site.setSiteUrl(siteUrl);
        return site;
    }
}
