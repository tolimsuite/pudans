package cn.tolim.pudans.core.ai.provider;

import cn.tolim.pudans.contract.ai.dto.AiProviderDescriptor;
import cn.tolim.pudans.contract.ai.dto.AiProviderModelDescriptor;
import cn.tolim.pudans.infra.exception.ApiException;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class AiProviders {

    private final Map<String, AiProvider> aliases;

    private final AiProviderHttp http;

    public AiProviders(List<AiProvider> providers) {
        this(providers, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public AiProviders(List<AiProvider> providers, AiProviderHttp http) {
        var indexed = new LinkedHashMap<String, AiProvider>();
        for (var provider : providers) {
            indexed.put(provider.id(), provider);
        }
        this.aliases = Map.copyOf(indexed);
        this.http = http;
    }

    public List<AiProviderDescriptor> list() {
        return aliases.values().stream()
                .map(AiProvider::descriptor)
                .distinct()
                .sorted(Comparator.comparing(AiProviderDescriptor::provider))
                .toList();
    }

    // 聚合内置供应商的官方模型目录并按供应商、类型与名称排序。
    public List<AiProviderModelDescriptor> documentedModels() {
        var models = new LinkedHashMap<String, AiProviderModelDescriptor>();
        for (var provider : aliases.values()) {
            var descriptor = provider.descriptor();
            for (var model : provider.documentedModels()) {
                var key = descriptor.provider() + "/" + model.modelId().toLowerCase(Locale.ROOT);
                models.putIfAbsent(key, documented(descriptor, model));
            }
        }
        return models.values().stream()
                .sorted(Comparator.comparing(AiProviderModelDescriptor::provider)
                        .thenComparing(AiProviderModelDescriptor::modelType)
                        .thenComparing(AiProviderModelDescriptor::displayName))
                .toList();
    }

    // 官方目录状态以能力矩阵为准，占位与退役模型默认停用。
    private static AiProviderModelDescriptor documented(
            AiProviderDescriptor provider, AiProviderModel model) {
        var status = text(model.catalog().get("adaptationStatus"));
        var enabled = !Boolean.FALSE.equals(model.catalog().get("enabled"))
                && !"RETIRED".equalsIgnoreCase(status)
                && !"PLACEHOLDER".equalsIgnoreCase(status);
        return new AiProviderModelDescriptor(
                provider.provider(),
                provider.displayName(),
                model.modelId(),
                model.displayName(),
                text(model.catalog().get("description")),
                model.modelType().value(),
                model.source(),
                enabled,
                status,
                model.contextWindow(),
                model.maxOutputTokens(),
                model.inputModalities(),
                model.outputModalities(),
                model.features(),
                model.parameterSchema(),
                model.catalog());
    }

    // 目录值只接受非空字符串。
    private static String text(Object value) {
        return value instanceof String string && !string.isBlank() ? string.trim() : null;
    }

    public Optional<AiProvider> find(String provider) {
        if (provider == null || provider.isBlank()) {
            return Optional.empty();
        }
        var normalized = provider.trim().toLowerCase(Locale.ROOT);
        var configured = aliases.get(normalized);
        if (configured != null) {
            return Optional.of(configured);
        }
        return http == null
                ? Optional.empty()
                : Optional.of(new ConfiguredAiProvider(provider.trim(), http));
    }

    public Optional<AiProvider> builtIn(String provider) {
        if (provider == null || provider.isBlank()) {
            return Optional.empty();
        }
        return Optional.ofNullable(aliases.get(provider.trim().toLowerCase(Locale.ROOT)));
    }

    public AiProvider require(String provider) {
        return find(provider)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "ai-provider-unsupported",
                        "不支持的 AI 供应商：" + provider + "。"));
    }

}
