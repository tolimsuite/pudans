package cn.tolim.pudans.core.ai.provider.dashscope;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.core.ai.protocol.AiProtocol;
import cn.tolim.pudans.core.ai.provider.AiProviderHttp;
import cn.tolim.pudans.core.ai.provider.AiProviderModel;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelEntity;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class DashScopeProviderTest {

    private static final String CATALOG = """
            {
              "object": "list",
              "data": [
                {
                  "id": "qwen-plus",
                  "object": "model",
                  "owned_by": "dashscope",
                  "name": "通义千问 Plus",
                  "context_window": 131072,
                  "max_output_tokens": 8192,
                  "input_modalities": ["text", "image"],
                  "output_modalities": ["text"]
                },
                {
                  "id": "wan3.0-video",
                  "object": "model",
                  "owned_by": "dashscope"
                },
                {
                  "id": "happywan-prime",
                  "object": "model",
                  "owned_by": "qianwenai"
                },
                {
                  "id": "text-embedding-v4",
                  "object": "model",
                  "owned_by": "dashscope"
                },
                {
                  "id": "qwen-audio-3.1-tts-plus",
                  "object": "model",
                  "owned_by": "dashscope"
                }
              ]
            }
            """;

    @Mock
    AiProviderHttp http;

    @Test
    void describesTheDashScopeProviderAndItsCapabilities() {
        var provider = provider();
        var descriptor = provider.descriptor();

        assertThat(descriptor.provider()).isEqualTo("dashscope");
        assertThat(descriptor.displayName()).isEqualTo("阿里云百炼");
        assertThat(descriptor.defaultBaseUrl())
                .isEqualTo("https://dashscope.aliyuncs.com/compatible-mode/v1");
        assertThat(descriptor.defaultProtocol()).isEqualTo("chat-completions");
        assertThat(descriptor.protocols()).containsExactly("chat-completions");
        assertThat(descriptor.modelTypes())
                .containsExactly("chat", "embedding", "rerank", "image", "video", "audio");
        assertThat(descriptor.capabilities())
                .extracting(capability -> capability.code() + ":" + capability.status())
                .containsExactly(
                        "chat:available",
                        "reasoning:available",
                        "tools:available",
                        "vision:available",
                        "files:available",
                        "tts:available",
                        "asr:available",
                        "embedding:available",
                        "image:available",
                        "video:available",
                        "audio:available");
    }

    @Test
    void resolvesTheModelCatalogUrlFromEveryDocumentedBaseUrl() {
        var provider = provider();

        assertThat(provider.modelsUrl(null))
                .isEqualTo("https://dashscope.aliyuncs.com/compatible-mode/v1/models");
        assertThat(provider.modelsUrl("https://dashscope.aliyuncs.com/"))
                .isEqualTo("https://dashscope.aliyuncs.com/compatible-mode/v1/models");
        assertThat(provider.modelsUrl("https://dashscope.aliyuncs.com/compatible-mode/v1"))
                .isEqualTo("https://dashscope.aliyuncs.com/compatible-mode/v1/models");
        assertThat(provider.modelsUrl("https://dashscope.aliyuncs.com/compatible-mode"))
                .isEqualTo("https://dashscope.aliyuncs.com/compatible-mode/v1/models");
        assertThat(provider.modelsUrl("https://dashscope.aliyuncs.com/api/v1"))
                .isEqualTo("https://dashscope.aliyuncs.com/compatible-mode/v1/models");
        assertThat(provider.modelsUrl("https://dashscope.aliyuncs.com/v1"))
                .isEqualTo("https://dashscope.aliyuncs.com/compatible-mode/v1/models");
    }

    @Test
    void resolvesTheMediaApiBaseUrlFromEveryDocumentedBaseUrl() {
        assertThat(DashScopeProvider.mediaBaseUrl(null))
                .isEqualTo("https://dashscope.aliyuncs.com/api/v1");
        assertThat(DashScopeProvider.mediaBaseUrl("https://dashscope.aliyuncs.com/"))
                .isEqualTo("https://dashscope.aliyuncs.com/api/v1");
        assertThat(DashScopeProvider.mediaBaseUrl(
                        "https://dashscope.aliyuncs.com/compatible-mode/v1"))
                .isEqualTo("https://dashscope.aliyuncs.com/api/v1");
        assertThat(DashScopeProvider.mediaBaseUrl(
                        "https://dashscope.aliyuncs.com/compatible-mode"))
                .isEqualTo("https://dashscope.aliyuncs.com/api/v1");
        assertThat(DashScopeProvider.mediaBaseUrl("https://dashscope.aliyuncs.com/api/v1"))
                .isEqualTo("https://dashscope.aliyuncs.com/api/v1");
        assertThat(DashScopeProvider.mediaBaseUrl("https://dashscope.aliyuncs.com/v1"))
                .isEqualTo("https://dashscope.aliyuncs.com/api/v1");
        assertThat(DashScopeProvider.mediaBaseUrl("https://maas.qianwenaiapi.com"))
                .isEqualTo("https://maas.qianwenaiapi.com/api/v1");
        assertThat(DashScopeProvider.mediaBaseUrl("https://cn-beijing.maas.qianwenaiapi.com/api/v1"))
                .isEqualTo("https://cn-beijing.maas.qianwenaiapi.com/api/v1");
        assertThat(DashScopeProvider.mediaBaseUrl("https://proxy.example.com/dashscope"))
                .isEqualTo("https://proxy.example.com/dashscope/api/v1");
    }

    @Test
    void parsesTheModelCatalogWithLimitsModalitiesAndTypes() {
        var provider = provider();
        var channel = channel("https://dashscope.aliyuncs.com");
        when(http.getJson(any(), eq(Map.of("apiKey", "secret")), any(Duration.class)))
                .thenReturn(Mono.just(CATALOG));

        StepVerifier.create(provider.discover(channel, Map.of("apiKey", "secret")))
                .assertNext(models -> {
                    assertThat(models).hasSize(9);

                    var chat = model(models, "qwen-plus");
                    assertThat(chat.modelId()).isEqualTo("qwen-plus");
                    assertThat(chat.displayName()).isEqualTo("通义千问 Plus");
                    assertThat(chat.modelType().value()).isEqualTo("chat");
                    assertThat(chat.contextWindow()).isEqualTo(131_072);
                    assertThat(chat.maxOutputTokens()).isEqualTo(8_192);
                    assertThat(chat.inputModalities()).containsExactly("text", "image");
                    assertThat(chat.outputModalities()).containsExactly("text");
                    assertThat(chat.catalog())
                            .containsEntry("provider", "dashscope")
                            .containsEntry("model", "qwen-plus")
                            .containsEntry("source", "provider")
                            .containsEntry("ownedBy", "dashscope");

                    var video = model(models, "wan3.0-video");
                    assertThat(video.modelType().value()).isEqualTo("video");
                    assertThat(video.displayName()).isEqualTo("万相 3.0 视频生成");
                    assertThat(video.catalog()).containsEntry("source", "provider-documented");
                    assertThat(video.parameterSchema()).isNotEmpty();

                    var embedding = model(models, "text-embedding-v4");
                    assertThat(embedding.modelType().value()).isEqualTo("embedding");

                    var audio = model(models, "qwen-audio-3.1-tts-plus");
                    assertThat(audio.modelType().value()).isEqualTo("audio");
                    assertThat(audio.catalog()).containsEntry("source", "provider-documented");
                    assertThat(audio.parameterSchema()).isNotEmpty();

                    var happyWan = model(models, "happywan-prime");
                    assertThat(happyWan.modelType().value()).isEqualTo("video");
                    assertThat(happyWan.displayName()).isEqualTo("HappyWan Prime 极速版");
                    assertThat(happyWan.catalog()).containsEntry("source", "provider-documented");
                    assertThat(happyWan.parameterSchema()).isNotEmpty();

                    assertThat(models)
                            .extracting(AiProviderModel::modelId)
                            .contains(
                                    "wan3.0-video-prime",
                                    "happywan-prime",
                                    "qwen-image-2.0-pro",
                                    "qwen-image-3.0-pro",
                                    "qwen-audio-3.1-tts-flash");
                })
                .verifyComplete();

        var uri = ArgumentCaptor.forClass(URI.class);
        verify(http).getJson(
                uri.capture(), eq(Map.of("apiKey", "secret")), eq(Duration.ofMillis(30_000)));
        assertThat(uri.getValue())
                .isEqualTo(URI.create(
                        "https://dashscope.aliyuncs.com/compatible-mode/v1/models"));
    }

    @Test
    void rejectsCatalogPayloadsWithoutADataArray() {
        var provider = provider();
        when(http.getJson(any(), any(), any(Duration.class))).thenReturn(Mono.just("{}"));

        StepVerifier.create(provider.discover(
                        channel("https://dashscope.aliyuncs.com"), Map.of("apiKey", "secret")))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("ai-provider-discovery-invalid-response");
                })
                .verify();
    }

    @Test
    void exposesTheChatCompletionsProfileOnly() {
        var provider = provider();

        assertThat(provider.protocolProfile(AiProtocol.CHAT_COMPLETIONS))
                .isInstanceOf(DashScopeProvider.DashScopeChatCompletionsProfile.class);
        assertThat(provider.protocolProfile(AiProtocol.MESSAGES)).isNull();
        assertThat(provider.protocolProfile(AiProtocol.RESPONSES)).isNull();
    }

    @Test
    void acceptsOnlyDashScopeModelIdentifiers() {
        var provider = provider();

        assertThat(provider.acceptsModel("qwen-plus")).isTrue();
        assertThat(provider.acceptsModel(" Qwen-VL-Max ")).isTrue();
        assertThat(provider.acceptsModel("wan3.0-video")).isTrue();
        assertThat(provider.acceptsModel("happywan-prime")).isTrue();
        assertThat(provider.acceptsModel(" HappyWan-Prime ")).isTrue();
        assertThat(provider.acceptsModel("qvq-max")).isTrue();
        assertThat(provider.acceptsModel("text-embedding-v4")).isTrue();
        assertThat(provider.acceptsModel("multimodal-embedding-v1")).isTrue();
        assertThat(provider.acceptsModel("gte-rerank-v2")).isTrue();
        assertThat(provider.acceptsModel("gpt-5")).isFalse();
        assertThat(provider.acceptsModel(null)).isFalse();
    }

    private DashScopeProvider provider() {
        return new DashScopeProvider(http);
    }

    private static AiChannelEntity channel(String baseUrl) {
        var channel = new AiChannelEntity();
        channel.setProvider("dashscope");
        channel.setProtocol("chat-completions");
        channel.setBaseUrl(baseUrl);
        channel.setTimeoutMs(30_000);
        return channel;
    }

    private static AiProviderModel model(List<AiProviderModel> models, String modelId) {
        return models.stream()
                .filter(model -> model.modelId().equals(modelId))
                .findFirst()
                .orElseThrow();
    }
}
