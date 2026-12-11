package cn.tolim.pudans.core.storage;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import cn.tolim.pudans.contract.storage.StorageFile;
import cn.tolim.pudans.contract.storage.StorageFileState;
import cn.tolim.pudans.core.webhook.OutboundRequestValidator;
import cn.tolim.pudans.extension.contract.ApiGroups;
import cn.tolim.pudans.core.storage.driver.StorageCapability;
import cn.tolim.pudans.core.storage.driver.StorageDriverResolver;
import cn.tolim.pudans.core.storage.driver.StorageReadOptions;
import cn.tolim.pudans.core.storage.driver.StorageReadResult;
import cn.tolim.pudans.core.storage.driver.StorageSource;
import cn.tolim.pudans.core.storage.driver.StorageSourceOptions;
import cn.tolim.pudans.core.storage.download.DownloadUrl;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.setting.ParameterGroups;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

@Service
public class Downloads {

    private final FileRecords fileRecords;

    private final StorageDriverResolver driverResolver;

    private final TransferTokens transferTokens;

    private final ParameterGroups parameterGroups;

    private final Policies policies;

    private final OutboundRequestValidator outboundRequestValidator;

    // 聚合文件记录、驱动解析与令牌签发依赖。
    public Downloads(
            FileRecords fileRecords,
            StorageDriverResolver driverResolver,
            TransferTokens transferTokens,
            ParameterGroups parameterGroups,
            Policies policies,
            OutboundRequestValidator outboundRequestValidator) {
        this.fileRecords = fileRecords;
        this.driverResolver = driverResolver;
        this.transferTokens = transferTokens;
        this.parameterGroups = parameterGroups;
        this.policies = policies;
        this.outboundRequestValidator = outboundRequestValidator;
    }

    // 生成受令牌保护且有效期受限的下载地址。
    public Mono<DownloadUrl> downloadUrl(String fileId, Duration requestedTtl) {
        return fileRecords.get(fileId).flatMap(file -> {
            ensureActive(file);
            return parameterGroups
                    .getStorage()
                    .map(settings -> {
                        var defaultTtl = Duration.ofSeconds(
                                settings.getDownloadTokenTtlSeconds() == null
                                        ? 300
                                        : settings.getDownloadTokenTtlSeconds());
                        var ttl = requestedTtl == null
                                        || requestedTtl.isZero()
                                        || requestedTtl.isNegative()
                                ? defaultTtl
                                : requestedTtl;
                        if (ttl.compareTo(defaultTtl) > 0) {
                            ttl = defaultTtl;
                        }
                        var expiresAt = Instant.now().plus(ttl);
                        var token = transferTokens.signDownload(fileId, ttl);
                        var url = ApiGroups.API_PREFIX
                                + "/storagefiles/"
                                + fileId
                                + "/content?token="
                                + token;
                        return new DownloadUrl(url, expiresAt);
                    });
        });
    }

    // 读取文件内容前先校验文件可读。
    public Mono<StorageReadResult> open(String fileId, StorageReadOptions options) {
        return fileRecords.get(fileId).flatMap(file -> {
            ensureActive(file);
            return driverResolver
                    .driver(file.getSpec().getPolicy())
                    .flatMap(driver -> driver.get(file.getSpec().getStorageKey(), options));
        });
    }

    // 仅在策略允许且驱动支持时返回预签名直链。
    public Mono<StorageSource> sourceUrl(String fileId, StorageSourceOptions options) {
        return fileRecords.get(fileId).flatMap(file -> {
            ensureActive(file);
            return policies.get(file.getSpec().getPolicy()).flatMap(policy -> {
                if (policy.getSpec().isProxyDownload()) {
                    return Mono.empty();
                }
                return driverResolver.driver(file.getSpec().getPolicy()).flatMap(driver -> {
                    if (!driver.capabilities().contains(StorageCapability.PRESIGNED_SOURCE)) {
                        return Mono.empty();
                    }
                    return driver.source(file.getSpec().getStorageKey(), options)
                            .filter(source -> !source.proxyRequired() && source.url() != null);
                });
            });
        });
    }

    // 直链不可用时回退到带令牌的公网代理地址，供供应商拉取素材。
    public Mono<StorageSource> providerSourceUrl(String fileId, StorageSourceOptions options) {
        return sourceUrl(fileId, options)
                .switchIfEmpty(Mono.defer(() -> downloadUrl(fileId, options.ttl())
                        .flatMap(download -> publicDownloadUrl(download.url())
                                .map(url -> new StorageSource(
                                        URI.create(url), download.expiresAt(), true)))));
    }

    // 将相对下载地址拼接为站点绝对地址并校验公网可达。
    private Mono<String> publicDownloadUrl(String path) {
        return parameterGroups
                .getSite()
                .flatMap(site -> Mono.fromCallable(() -> absolutePublicUrl(site.getSiteUrl(), path))
                        .subscribeOn(Schedulers.boundedElastic()))
                .onErrorResume(IllegalArgumentException.class, error -> Mono.empty());
    }

    // 保留站点路径前缀后追加接口路径，避免反向代理下丢失前缀。
    private String absolutePublicUrl(String siteUrl, String path) {
        if (!StringUtils.hasText(siteUrl)) {
            return null;
        }
        var base = URI.create(siteUrl.trim());
        var authority = base.getRawAuthority();
        if (base.getScheme() == null || authority == null) {
            return null;
        }
        var basePath = base.getRawPath() == null ? "" : base.getRawPath().replaceAll("/+$", "");
        var candidate = base.getScheme() + "://" + authority + basePath
                + (path.startsWith("/") ? path : "/" + path);
        outboundRequestValidator.validate(candidate, "供应商素材地址");
        return candidate;
    }

    // 校验下载令牌与目标文件是否匹配。
    public void verify(String token, String fileId) {
        transferTokens.verifyDownload(token, fileId);
    }

    // 非可读状态统一按文件不存在处理。
    private void ensureActive(StorageFile file) {
        if (file.getSpec().getState() != StorageFileState.ACTIVE) {
            throw new ApiException(HttpStatus.NOT_FOUND, "storage-file-not-found", "文件不存在。");
        }
    }
}
