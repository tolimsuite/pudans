package cn.tolim.pudans.core.ai.catalog;

import cn.tolim.pudans.contract.ai.AiCapabilityState;
import cn.tolim.pudans.contract.ai.dto.AiCapabilityDescriptor;
import cn.tolim.pudans.contract.ai.dto.AiCapabilityModelItem;
import cn.tolim.pudans.contract.ai.dto.AiCapabilityStatusRequest;
import cn.tolim.pudans.contract.ai.dto.AiProviderCapabilityCode;
import cn.tolim.pudans.contract.ai.dto.AiToolDescriptor;
import cn.tolim.pudans.core.ai.AiSupport;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.ai.AiModelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiModelRepository.AvailableModel;
import cn.tolim.pudans.infra.r2dbc.ai.catalog.AiCapabilityStateRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class AiCapabilities {

    private static final Pattern KEY_PATTERN =
            Pattern.compile("^[a-z0-9][a-z0-9._-]{0,127}$");

    private static final List<String> CAPABILITY_ORDER = List.of(
            "chat", "image", "video", "audio", "embedding", "rerank");

    private static final Map<String, String> CAPABILITY_LABELS = labels();

    private final AiModelRepository models;

    private final AiCapabilityStateRepository states;

    private final ObjectProvider<AiCapabilityRegistry> capabilityRegistry;

    private final AiOfficialModelDirectory officialModels;

    private Clock clock = Clock.systemUTC();

    // 管理端完整列出当前模型和运行时工具能够提供的全部能力。
    public Flux<AiCapabilityDescriptor> list() {
        return descriptors().flatMapIterable(items -> items);
    }

    // 返回被显式停用的能力键，未落库的能力默认启用。
    public Mono<Set<String>> disabledKeys() {
        return states
                .findAll()
                .filter(state -> !state.enabled())
                .map(AiCapabilityState::capabilityKey)
                .collectList()
                .map(Set::copyOf);
    }

    // 能力开关按需查询，避免调用方为单个校验加载完整目录。
    public Mono<Boolean> isEnabled(String capabilityKey) {
        if (!StringUtils.hasText(capabilityKey)) {
            return Mono.just(false);
        }
        return states
                .findByKey(capabilityKey.trim().toLowerCase(Locale.ROOT))
                .map(AiCapabilityState::enabled)
                .defaultIfEmpty(true);
    }

    // 下钻列表与能力计数共用同一份矩阵和同一条查询。
    public Flux<AiCapabilityModelItem> models(String capabilityKey) {
        var key = normalizedKey(capabilityKey);
        if (!officialModels.capabilities().contains(key)) {
            return Flux.error(new ApiException(
                    HttpStatus.NOT_FOUND,
                    "ai-capability-not-found",
                    "能力不存在或当前没有可用模型。"));
        }
        return officialModels(key).map(model -> new AiCapabilityModelItem(
                model.id(),
                model.logicalName(),
                model.displayName(),
                key,
                model.provider(),
                model.upstreamModelKey(),
                model.status(),
                model.updatedAt()));
    }

    // 只允许调整当前真实存在的能力，防止写入无主开关。
    public Mono<AiCapabilityDescriptor> update(
            String capabilityKey, AiCapabilityStatusRequest request) {
        if (request == null || request.enabled() == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "ai-capability-enabled-required",
                    "必须指定能力启用状态。"));
        }
        return Mono.defer(() -> {
            var key = normalizedKey(capabilityKey);
            var enabled = request.enabled();
            return descriptors()
                    .flatMap(items -> {
                        var existing = items.stream()
                                .filter(item -> key.equals(item.key()))
                                .findFirst()
                                .orElse(null);
                        if (existing == null) {
                            return Mono.error(new ApiException(
                                    HttpStatus.NOT_FOUND,
                                    "ai-capability-not-found",
                                    "能力不存在或当前没有可用模型。"));
                        }
                        return states
                                .upsert(key, enabled, Instant.now(clock))
                                .map(saved -> new AiCapabilityDescriptor(
                                        existing.key(),
                                        existing.label(),
                                        existing.description(),
                                        existing.source(),
                                        saved.enabled(),
                                        existing.modelCount(),
                                        saved.updatedAt()));
                    });
        });
    }

    // 目录来自官方矩阵内的可用模型和运行时工具，状态表只覆盖启停结果。
    private Mono<List<AiCapabilityDescriptor>> descriptors() {
        return Mono.zip(
                        officialModels().collectList(),
                        states.findAll().collectList(),
                        registeredTools().collectList())
                .map(tuple -> build(tuple.getT1(), tuple.getT2(), tuple.getT3()));
    }

    private Flux<Map.Entry<String, List<AvailableModel>>> officialModels() {
        return Flux.fromIterable(officialModels.capabilities())
                .flatMap(capability -> officialModels(capability)
                        .collectList()
                        .map(models -> Map.entry(capability, models)));
    }

    private Flux<AvailableModel> officialModels(String capability) {
        return models.findAvailableByCapability(capability)
                .filter(model -> AiSupport.catalogAvailable(model.capabilities()))
                .filter(model -> officialModels.official(
                        capability, model.provider(), model.upstreamModelKey()));
    }

    private Flux<AiToolDescriptor> registeredTools() {
        var registry = capabilityRegistry.getIfAvailable();
        if (registry == null) {
            return Flux.empty();
        }
        return registry.tools().filter(AiToolDescriptor::enabled);
    }

    private static List<AiCapabilityDescriptor> build(
            List<Map.Entry<String, List<AvailableModel>>> officialModels,
            List<AiCapabilityState> states,
            List<AiToolDescriptor> tools) {
        var stateByKey = new LinkedHashMap<String, AiCapabilityState>();
        for (var state : states) {
            stateByKey.put(state.capabilityKey(), state);
        }
        var result = new ArrayList<AiCapabilityDescriptor>();
        for (var entry : officialModels) {
            var count = entry.getValue().size();
            if (count == 0) {
                continue;
            }
            var key = entry.getKey();
            var state = stateByKey.get(key);
            result.add(new AiCapabilityDescriptor(
                    key,
                    CAPABILITY_LABELS.getOrDefault(key, key),
                    "由 " + count + " 个可用模型提供。",
                    "model",
                    state == null || state.enabled(),
                    count,
                    state == null ? null : state.updatedAt()));
        }
        for (var tool : tools) {
            var state = stateByKey.get(tool.key());
            result.add(new AiCapabilityDescriptor(
                    tool.key(),
                    tool.label(),
                    tool.description(),
                    "tool",
                    state == null || state.enabled(),
                    0,
                    state == null ? null : state.updatedAt()));
        }
        result.sort(Comparator.comparingInt(AiCapabilities::order)
                .thenComparing(AiCapabilityDescriptor::label)
                .thenComparing(AiCapabilityDescriptor::key));
        return List.copyOf(result);
    }

    private static int order(AiCapabilityDescriptor capability) {
        var index = CAPABILITY_ORDER.indexOf(capability.key());
        if (index >= 0) {
            return index;
        }
        return capability.source().equals("tool") ? 100 : 50;
    }

    private static Map<String, String> labels() {
        var labels = new LinkedHashMap<String, String>();
        for (var capability : AiProviderCapabilityCode.values()) {
            labels.put(capability.code(), capability.label());
        }
        labels.put("rerank", "重排序");
        return Map.copyOf(labels);
    }

    private static String normalizedKey(String value) {
        var key = AiSupport.requiredText(
                        value, "ai-capability-key-invalid", "能力键不能为空。")
                .toLowerCase(Locale.ROOT);
        if (!KEY_PATTERN.matcher(key).matches()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "ai-capability-key-invalid",
                    "能力键只能包含小写字母、数字、点、下划线和连字符。");
        }
        return key;
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }
}
