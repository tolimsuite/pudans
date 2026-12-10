package cn.tolim.pudans.core.ai.provider.dashscope;

import cn.tolim.pudans.contract.ai.AiModelType;
import cn.tolim.pudans.contract.ai.dto.AiProviderCapabilityCode;
import cn.tolim.pudans.contract.ai.dto.AiProviderDescriptor;
import cn.tolim.pudans.core.ai.protocol.AiProtocol;
import cn.tolim.pudans.core.ai.protocol.AiProtocolProfile;
import cn.tolim.pudans.core.ai.protocol.chatcompletions.ChatCompletionsProfile;
import cn.tolim.pudans.core.ai.provider.AiProvider;
import cn.tolim.pudans.core.ai.provider.AiProviderCapabilities;
import cn.tolim.pudans.core.ai.provider.AiProviderHttp;
import cn.tolim.pudans.core.ai.provider.AiProviderModel;
import cn.tolim.pudans.infra.contract.utils.JsonUtils;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelEntity;
import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;

@Component
public class DashScopeProvider implements AiProvider {

    static final String PROVIDER = "dashscope";

    private static final String DEFAULT_BASE_URL =
            "https://dashscope.aliyuncs.com/compatible-mode/v1";

    private static final String COMPATIBLE_SUFFIX = "/compatible-mode/v1";

    private static final AiProtocolProfile CHAT_COMPLETIONS =
            new DashScopeChatCompletionsProfile();

    private static final Set<AiProviderCapabilityCode> CAPABILITIES = Set.of(
            AiProviderCapabilityCode.CHAT,
            AiProviderCapabilityCode.REASONING,
            AiProviderCapabilityCode.TOOLS,
            AiProviderCapabilityCode.VISION,
            AiProviderCapabilityCode.FILES,
            AiProviderCapabilityCode.EMBEDDING,
            AiProviderCapabilityCode.IMAGE,
            AiProviderCapabilityCode.VIDEO,
            AiProviderCapabilityCode.TTS,
            AiProviderCapabilityCode.ASR,
            AiProviderCapabilityCode.AUDIO);

    private final AiProviderHttp http;

    // 共享 HTTP 客户端，渠道配置在每次请求时解析。
    public DashScopeProvider(AiProviderHttp http) {
        this.http = http;
    }

    // 描述符声明兼容模式与多模态能力，媒体生成走独立 SDK 基址。
    @Override
    public AiProviderDescriptor descriptor() {
        return new AiProviderDescriptor(
                PROVIDER,
                "阿里云百炼",
                "阿里云百炼（DashScope）兼容模式接入千问文本、向量与多模态模型，"
                        + "媒体生成使用官方 DashScope SDK。",
                "https://www.aliyun.com/product/bailian",
                "https://help.aliyun.com/zh/model-studio/",
                DEFAULT_BASE_URL,
                "chat-completions",
                List.of("chat-completions"),
                List.of("chat", "embedding", "rerank", "image", "video", "audio"),
                List.of(PROVIDER),
                false,
                AiProviderCapabilities.available(CAPABILITIES));
    }

    // 目录接口返回官方文档声明的媒体模型。
    @Override
    public List<AiProviderModel> documentedModels() {
        return DashScopeCatalog.documentedModels();
    }

    // 发现结果与文档目录合并，文档模型补足接口未返回的条目。
    @Override
    public Mono<List<AiProviderModel>> discover(
            AiChannelEntity channel, Map<String, String> credentials) {
        var timeout = channel.getTimeoutMs() == null || channel.getTimeoutMs() <= 0
                ? http.responseTimeout()
                : Duration.ofMillis(channel.getTimeoutMs());
        return http.getJson(
                        URI.create(modelsUrl(channel.getBaseUrl())), credentials, timeout)
                .map(DashScopeProvider::models)
                .map(models -> merged(models, DashScopeCatalog.documentedModels()));
    }

    // 只支持 Chat Completions，其他协议返回 null 由上层拒绝。
    @Override
    public AiProtocolProfile protocolProfile(AiProtocol protocol) {
        return protocol == AiProtocol.CHAT_COMPLETIONS ? CHAT_COMPLETIONS : null;
    }

    // 按官方命名前缀识别模型归属，避免误接第三方模型。
    @Override
    public boolean acceptsModel(String modelId) {
        if (modelId == null) {
            return false;
        }
        var value = modelId.trim().toLowerCase(Locale.ROOT);
        return value.startsWith("qwen")
                || value.startsWith("wan")
                || value.startsWith("happywan")
                || value.startsWith("qvq")
                || value.startsWith("text-embedding")
                || value.startsWith("multimodal-embedding")
                || value.startsWith("gte-rerank");
    }

    // 向量接口沿用兼容模式，可直接复用 OpenAI 协议。
    @Override
    public boolean supportsOpenAiCompatibleEmbedding() {
        return true;
    }

    // 允许渠道已带兼容路径，否则剥离版本后缀后重新拼接。
    @Override
    public String chatCompletionsBaseUrl(String baseUrl) {
        var normalized = resolveBaseUrl(baseUrl);
        if (normalized.endsWith(COMPATIBLE_SUFFIX)) {
            return normalized;
        }
        for (var suffix : List.of("/api/v1", "/compatible-mode", "/v1")) {
            if (normalized.endsWith(suffix)) {
                normalized = normalized.substring(0, normalized.length() - suffix.length());
            }
        }
        return normalized + COMPATIBLE_SUFFIX;
    }

    // 向量接口复用兼容模式基址，无需单独配置。
    @Override
    public String embeddingBaseUrl(String baseUrl) {
        return chatCompletionsBaseUrl(baseUrl);
    }

    // 模型目录位于兼容模式 /models 端点。
    @Override
    public String modelsUrl(String baseUrl) {
        return chatCompletionsBaseUrl(baseUrl) + "/models";
    }

    // 媒体生成使用 DashScope 原生 /api/v1，而不是兼容模式路径。
    public static String mediaBaseUrl(String baseUrl) {
        var normalized = AiProvider.stripTrailingSlash(
                StringUtils.hasText(baseUrl) ? baseUrl.trim() : DEFAULT_BASE_URL);
        for (var suffix : List.of(COMPATIBLE_SUFFIX, "/compatible-mode", "/api/v1", "/v1")) {
            if (normalized.endsWith(suffix)) {
                normalized = normalized.substring(0, normalized.length() - suffix.length());
            }
        }
        return normalized + "/api/v1";
    }

    // 目录按模型标识去重，缺失标识的条目直接跳过。
    private static List<AiProviderModel> models(String body) {
        try {
            if (!JsonUtils.mapper().readTree(body).path("data").isArray()) {
                throw new IllegalArgumentException("模型目录缺少 data 数组");
            }
            var response = JsonUtils.jsonToObject(body, DashScopeModelsResponse.class);
            var models = new LinkedHashMap<String, AiProviderModel>();
            for (var model : response.data()) {
                if (model == null || !StringUtils.hasText(model.id())) {
                    continue;
                }
                var id = model.id().trim();
                models.putIfAbsent(
                        id.toLowerCase(Locale.ROOT),
                        DashScopeCatalog.enrich(new AiProviderModel(
                                id,
                                StringUtils.hasText(model.name()) ? model.name().trim() : id,
                                modelType(id),
                                "provider",
                                positive(model.contextWindow()),
                                positive(model.maxOutputTokens()),
                                strings(model.inputModalities()),
                                strings(model.outputModalities()),
                                List.of(),
                                catalog(model))));
            }
            return List.copyOf(models.values());
        } catch (Exception error) {
            throw AiProviderHttp.invalidResponse(error);
        }
    }

    // 接口目录优先，文档条目只补足缺失模型。
    private static List<AiProviderModel> merged(
            List<AiProviderModel> primary, List<AiProviderModel> documented) {
        var models = new LinkedHashMap<String, AiProviderModel>();
        for (var model : primary) {
            models.putIfAbsent(model.modelId().toLowerCase(Locale.ROOT), model);
        }
        for (var model : documented) {
            models.putIfAbsent(model.modelId().toLowerCase(Locale.ROOT), model);
        }
        return List.copyOf(models.values());
    }

    // 百炼模型目录只返回标识，按官方命名前缀归属模型类型。
    private static AiModelType modelType(String modelId) {
        var value = modelId.toLowerCase(Locale.ROOT);
        if (value.startsWith("text-embedding") || value.contains("embedding")) {
            return AiModelType.EMBEDDING;
        }
        if (value.contains("rerank")) {
            return AiModelType.RERANK;
        }
        if (value.startsWith("wan") || value.startsWith("happywan") || value.contains("video")) {
            return AiModelType.VIDEO;
        }
        if (value.startsWith("qwen-image") || value.contains("image")) {
            return AiModelType.IMAGE;
        }
        if (value.startsWith("qwen-audio")
                || value.startsWith("qwen-tts")
                || value.contains("tts")
                || value.contains("asr")) {
            return AiModelType.AUDIO;
        }
        return AiModelType.CHAT;
    }

    // 目录元数据保留供应商来源与实际模型标识。
    private static Map<String, Object> catalog(DashScopeModel model) {
        var values = new LinkedHashMap<String, Object>();
        values.put("provider", PROVIDER);
        values.put("model", model.id().trim());
        values.put("source", "provider");
        if (StringUtils.hasText(model.ownedBy())) {
            values.put("ownedBy", model.ownedBy().trim());
        }
        return Map.copyOf(values);
    }

    // 去重并保留顺序，空白值不进入列表。
    private static List<String> strings(List<?> values) {
        if (values == null) {
            return List.of();
        }
        var normalized = new ArrayList<String>();
        for (var value : values) {
            if (value instanceof String string && StringUtils.hasText(string)) {
                var text = string.trim();
                if (!normalized.contains(text)) {
                    normalized.add(text);
                }
            }
        }
        return List.copyOf(normalized);
    }

    // 非正数视为未声明，避免把 0 当成有效上限。
    private static Integer positive(Integer value) {
        return value != null && value > 0 ? value : null;
    }

    record DashScopeChatCompletionsProfile() implements ChatCompletionsProfile {}
}
