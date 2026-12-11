package cn.tolim.pudans.core.ai.provider.tokenhub;

import cn.tolim.pudans.contract.ai.AiModelType;
import cn.tolim.pudans.contract.ai.dto.AiProviderCapabilityCode;
import cn.tolim.pudans.contract.ai.dto.AiProviderDescriptor;
import cn.tolim.pudans.core.ai.protocol.AiProtocol;
import cn.tolim.pudans.core.ai.protocol.AiProtocolProfile;
import cn.tolim.pudans.core.ai.protocol.chatcompletions.StandardChatCompletionsProfile;
import cn.tolim.pudans.core.ai.provider.AiProvider;
import cn.tolim.pudans.core.ai.provider.AiProviderCapabilities;
import cn.tolim.pudans.core.ai.provider.AiProviderHttp;
import cn.tolim.pudans.core.ai.provider.AiProviderModel;
import cn.tolim.pudans.infra.contract.utils.JsonUtils;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelEntity;
import java.net.URI;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;

@Component
public class TokenHubProvider implements AiProvider {

    static final String PROVIDER = "tokenhub";

    private static final String DEFAULT_BASE_URL = "https://tokenhub.tencentmaas.com";

    private static final String API_VERSION = "/v1";

    private static final AiProtocolProfile CHAT_COMPLETIONS =
            new StandardChatCompletionsProfile();

    private static final Set<AiProviderCapabilityCode> CAPABILITIES = Set.of(
            AiProviderCapabilityCode.CHAT,
            AiProviderCapabilityCode.TOOLS,
            AiProviderCapabilityCode.VISION,
            AiProviderCapabilityCode.EMBEDDING);

    private final AiProviderHttp http;

    public TokenHubProvider(AiProviderHttp http) {
        this.http = http;
    }

    // 描述符声明 OpenAI 兼容协议与文本、向量能力。
    @Override
    public AiProviderDescriptor descriptor() {
        return new AiProviderDescriptor(
                PROVIDER,
                "腾讯云 TokenHub",
                "腾讯云大模型服务平台 TokenHub，兼容 OpenAI 协议，接入对话、视觉、向量与媒体生成模型。",
                "https://cloud.tencent.com/product/tokenhub",
                "https://www.tencentcloud.com/document/product/1300/78941",
                DEFAULT_BASE_URL,
                "chat-completions",
                List.of("chat-completions"),
                List.of("chat", "embedding"),
                List.of(PROVIDER),
                false,
                AiProviderCapabilities.available(CAPABILITIES));
    }

    // 官方目录补齐接口未返回的上下文、模态与任务类型。
    @Override
    public List<AiProviderModel> documentedModels() {
        return TokenHubCatalog.documentedModels();
    }

    @Override
    public Mono<List<AiProviderModel>> discover(
            AiChannelEntity channel, Map<String, String> credentials) {
        var timeout = channel.getTimeoutMs() == null || channel.getTimeoutMs() <= 0
                ? http.responseTimeout()
                : Duration.ofMillis(channel.getTimeoutMs());
        return http.getJson(
                        URI.create(modelsUrl(channel.getBaseUrl())), credentials, timeout)
                .map(TokenHubProvider::models);
    }

    @Override
    public AiProtocolProfile protocolProfile(AiProtocol protocol) {
        return protocol == AiProtocol.CHAT_COMPLETIONS ? CHAT_COMPLETIONS : null;
    }

    // 平台聚合全量目录，媒体与 3D 模型按类型归类后入库展示。
    @Override
    public boolean acceptsModel(String modelId) {
        return StringUtils.hasText(modelId);
    }

    @Override
    public boolean supportsOpenAiCompatibleEmbedding() {
        return true;
    }

    @Override
    public String chatCompletionsBaseUrl(String baseUrl) {
        var normalized = resolveBaseUrl(baseUrl);
        return normalized.endsWith(API_VERSION) ? normalized : normalized + API_VERSION;
    }

    @Override
    public String embeddingBaseUrl(String baseUrl) {
        return chatCompletionsBaseUrl(baseUrl);
    }

    @Override
    public String modelsUrl(String baseUrl) {
        return chatCompletionsBaseUrl(baseUrl) + "/models";
    }

    private static List<AiProviderModel> models(String body) {
        try {
            if (!JsonUtils.mapper().readTree(body).path("data").isArray()) {
                throw new IllegalArgumentException("模型目录缺少 data 数组");
            }
            var response = JsonUtils.jsonToObject(body, TokenHubModelsResponse.class);
            var models = new LinkedHashMap<String, AiProviderModel>();
            for (var model : response.data()) {
                if (model == null || !StringUtils.hasText(model.id())) {
                    continue;
                }
                var id = model.id().trim();
                models.putIfAbsent(
                        id.toLowerCase(Locale.ROOT),
                        new AiProviderModel(
                                id,
                                StringUtils.hasText(model.name()) ? model.name().trim() : id,
                                modelType(id),
                                "provider",
                                model.contextLength(),
                                model.maxOutputTokens(),
                                List.of(),
                                List.of(),
                                List.of(),
                                catalog(model)));
            }
            return List.copyOf(models.values());
        } catch (Exception error) {
            throw AiProviderHttp.invalidResponse(error);
        }
    }

    // 目录保留 TokenHub 的创建时间与在线状态，离线模型默认停用。
    private static Map<String, Object> catalog(TokenHubModel model) {
        var values = new LinkedHashMap<String, Object>();
        values.put("provider", PROVIDER);
        values.put("model", model.id().trim());
        values.put("source", "provider");
        if (model.created() != null) {
            values.put("created", model.created());
        }
        if (StringUtils.hasText(model.status())) {
            var status = model.status().trim();
            values.put("status", status);
            if ("offline".equalsIgnoreCase(status)) {
                values.put("enabled", false);
            }
        }
        return Map.copyOf(values);
    }

    // TokenHub 聚合多家模型，按标识归类文本、向量与媒体类型。
    private static AiModelType modelType(String modelId) {
        var value = modelId.toLowerCase(Locale.ROOT);
        if (value.contains("embedding")) {
            return AiModelType.EMBEDDING;
        }
        if (value.contains("3d") || value.contains("world")) {
            return AiModelType.THREE_D;
        }
        if (value.contains("video")
                || value.contains("motion")
                || value.contains("previs")
                || value.contains("humanactor")
                || value.contains("nomas")) {
            return AiModelType.VIDEO;
        }
        if (value.contains("image") || value.contains("seedream")) {
            return AiModelType.IMAGE;
        }
        if (value.contains("speech")
                || value.contains("tts")
                || value.contains("asr")
                || value.contains("audio")
                || value.contains("music")
                || value.contains("voice")
                || value.contains("dubbing")) {
            return AiModelType.AUDIO;
        }
        return AiModelType.CHAT;
    }
}
