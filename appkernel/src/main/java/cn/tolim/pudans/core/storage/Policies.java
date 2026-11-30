package cn.tolim.pudans.core.storage;

import static cn.tolim.pudans.extension.contract.ExtensionUtil.defaultSort;
import static cn.tolim.pudans.extension.contract.index.query.Queries.equal;

import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import cn.tolim.pudans.contract.storage.StoragePolicy;
import cn.tolim.pudans.contract.storage.StoragePolicyType;
import cn.tolim.pudans.extension.contract.ListOptions;
import cn.tolim.pudans.extension.contract.ReactiveExtensionClient;
import cn.tolim.pudans.core.storage.driver.StorageTestResult;
import cn.tolim.pudans.infra.contract.ParameterSetting;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.setting.ParameterSettingFetcher;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Service
@RequiredArgsConstructor
public class Policies {

    private final ReactiveExtensionClient client;

    private final ParameterSettingFetcher settings;

    // 按名称读取存储策略。
    public Mono<StoragePolicy> get(String name) {
        return client.get(StoragePolicy.class, name);
    }

    // 保存策略并返回更新后的结果。
    public Mono<StoragePolicy> update(StoragePolicy policy) {
        return client.update(policy);
    }

    // 按类型列出全部存储策略。
    public Flux<StoragePolicy> list(StoragePolicyType type) {
        var options = ListOptions.builder().andQuery(equal("spec.type", type)).build();
        return client.listAll(StoragePolicy.class, options, defaultSort());
    }

    // 优先使用参数设置指定的默认策略，未配置时回退到默认标记。
    public Mono<StoragePolicy> defaultPolicy() {
        return settings.fetch(ParameterSetting.Storage.GROUP, ParameterSetting.Storage.class)
                .flatMap(storage -> StringUtils.hasText(storage.getDefaultStoragePolicy())
                        ? configuredDefault(storage.getDefaultStoragePolicy())
                        : flaggedDefaultPolicy())
                .switchIfEmpty(Mono.defer(this::flaggedDefaultPolicy));
    }

    // 返回首个就绪的默认标记策略，否则报不可用。
    private Mono<StoragePolicy> flaggedDefaultPolicy() {
        var options = ListOptions.builder()
                .andQuery(equal("spec.defaultPolicy", true))
                .build();
        return client.listAll(StoragePolicy.class, options, defaultSort())
                .filter(policy -> policy.getStatus() != null && policy.getStatus().isReady())
                .next()
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "storage-policy-default-missing",
                        "系统未配置可用的默认存储策略。")));
    }

    // 解析参数设置中的默认策略，缺失或未就绪时失败关闭。
    private Mono<StoragePolicy> configuredDefault(String name) {
        return client.fetch(StoragePolicy.class, name)
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "storage-policy-default-missing",
                        "默认存储策略不存在：" + name + "。")))
                .flatMap(policy -> {
                    if (policy.getStatus() != null && policy.getStatus().isReady()) {
                        return Mono.just(policy);
                    }
                    var message = policy.getStatus() == null
                            ? "策略尚未就绪。"
                            : policy.getStatus().getMessage();
                    return Mono.error(new ApiException(
                            HttpStatus.SERVICE_UNAVAILABLE,
                            "storage-policy-default-not-ready",
                            "默认存储策略不可用：" + message));
                });
    }

    // 要求策略就绪，否则返回不可用的原因。
    public Mono<StoragePolicy> requireReady(String name) {
        return get(name).flatMap(policy -> {
            if (policy.getStatus() != null && policy.getStatus().isReady()) {
                return Mono.just(policy);
            }
            var message = policy.getStatus() == null ? "策略尚未就绪。" : policy.getStatus().getMessage();
            return Mono.error(new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE, "storage-policy-not-ready", "存储策略不可用：" + message));
        });
    }

    // 将连通性测试结果写回策略状态。
    public Mono<StoragePolicy> recordTestResult(String name, StorageTestResult result) {
        return get(name).flatMap(policy -> {
            var status = Optional.ofNullable(policy.getStatus()).orElseGet(StoragePolicy.Status::new);
            status.setLastTestedAt(result.testedAt());
            status.setMessage(result.message());
            policy.setStatus(status);
            return client.update(policy);
        });
    }
}
