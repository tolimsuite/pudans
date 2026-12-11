package cn.tolim.pudans.core.ai.provider.tokenhub;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.core.ai.protocol.AiProtocol;
import cn.tolim.pudans.core.ai.protocol.chatcompletions.StandardChatCompletionsProfile;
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
class TokenHubProviderTest {

    private static final String CATALOG = """
            {
              "object": "list",
              "data": [
                {
                  "id": "hy4",
                  "object": "model",
                  "name": "hy4",
                  "created": 1783267200,
                  "status": "online",
                  "context_length": 131072,
                  "max_output_tokens": 8192
                },
                {
                  "id": "deepseek-v4-pro",
                  "object": "model",
                  "name": "DeepSeek-V4-Pro",
                  "created": 1776960000,
                  "status": "online"
                },
                {
                  "id": "kinfra-text-embedding-0.6b",
                  "object": "model",
                  "name": "Kinfra-Text-Embedding-0.6B",
                  "created": 1783267200,
                  "status": "online"
                },
                {
                  "id": "hy-3d-3.6",
                  "object": "model",
                  "name": "Hy3D 3.6",
                  "created": 1783267200,
                  "status": "online"
                },
                {
                  "id": "minimax-speech-2.8-hd",
                  "object": "model",
                  "name": "MiniMax Speech 2.8 HD",
                  "created": 1783267200,
                  "status": "online"
                },
                {
                  "id": "hy4-preview",
                  "object": "model",
                  "name": "hy4 preview",
                  "created": 1783267200,
                  "status": "offline"
                }
              ]
            }
            """;

    @Mock
    AiProviderHttp http;

    @Test
    void describesTheTokenHubProviderAndItsCapabilities() {
        var provider = provider();
        var descriptor = provider.descriptor();

        assertThat(descriptor.provider()).isEqualTo("tokenhub");
        assertThat(descriptor.displayName()).isEqualTo("腾讯云 TokenHub");
        assertThat(descriptor.defaultBaseUrl())
                .isEqualTo("https://tokenhub.tencentmaas.com");
        assertThat(descriptor.defaultProtocol()).isEqualTo("chat-completions");
        assertThat(descriptor.protocols()).containsExactly("chat-completions");
        assertThat(descriptor.modelTypes()).containsExactly("chat", "embedding");
        assertThat(descriptor.capabilities())
                .extracting(capability -> capability.code() + ":" + capability.status())
                .containsExactly(
                        "chat:available",
                        "tools:available",
                        "vision:available",
                        "embedding:available");
    }

    @Test
    void resolvesTheOpenAiCompatibleBaseUrlsFromEveryDocumentedEndpoint() {
        var provider = provider();

        assertThat(provider.modelsUrl(null))
                .isEqualTo("https://tokenhub.tencentmaas.com/v1/models");
        assertThat(provider.modelsUrl("https://tokenhub.tencentmaas.com/"))
                .isEqualTo("https://tokenhub.tencentmaas.com/v1/models");
        assertThat(provider.modelsUrl("https://tokenhub.tencentmaas.com/v1"))
                .isEqualTo("https://tokenhub.tencentmaas.com/v1/models");
        assertThat(provider.modelsUrl("https://tokenhub-intl.tencentcloudmaas.com"))
                .isEqualTo("https://tokenhub-intl.tencentcloudmaas.com/v1/models");
        assertThat(provider.modelsUrl("https://tokenhub-us.tencentcloudmaas.com/"))
                .isEqualTo("https://tokenhub-us.tencentcloudmaas.com/v1/models");
        assertThat(provider.chatCompletionsBaseUrl(null))
                .isEqualTo("https://tokenhub.tencentmaas.com/v1");
        assertThat(provider.embeddingBaseUrl("https://tokenhub.tencentmaas.com/v1"))
                .isEqualTo("https://tokenhub.tencentmaas.com/v1");
    }

    @Test
    void parsesTheModelCatalogWithTokenHubModelTypes() {
        var provider = provider();
        var channel = channel("https://tokenhub.tencentmaas.com");
        when(http.getJson(any(), eq(Map.of("apiKey", "secret")), any(Duration.class)))
                .thenReturn(Mono.just(CATALOG));

        StepVerifier.create(provider.discover(channel, Map.of("apiKey", "secret")))
                .assertNext(models -> {
                    assertThat(models).extracting(AiProviderModel::modelId)
                            .containsExactly(
                                    "hy4",
                                    "deepseek-v4-pro",
                                    "kinfra-text-embedding-0.6b",
                                    "hy-3d-3.6",
                                    "minimax-speech-2.8-hd",
                                    "hy4-preview");

                    var chat = model(models, "hy4");
                    assertThat(chat.displayName()).isEqualTo("hy4");
                    assertThat(chat.modelType().value()).isEqualTo("chat");
                    assertThat(chat.contextWindow()).isEqualTo(131_072);
                    assertThat(chat.maxOutputTokens()).isEqualTo(8192);
                    assertThat(chat.catalog())
                            .containsEntry("provider", "tokenhub")
                            .containsEntry("model", "hy4")
                            .containsEntry("source", "provider")
                            .containsEntry("created", 1_783_267_200L)
                            .containsEntry("status", "online");

                    var embedding = model(models, "kinfra-text-embedding-0.6b");
                    assertThat(embedding.modelType().value()).isEqualTo("embedding");

                    var threeD = model(models, "hy-3d-3.6");
                    assertThat(threeD.modelType().value()).isEqualTo("3d");

                    var speech = model(models, "minimax-speech-2.8-hd");
                    assertThat(speech.modelType().value()).isEqualTo("audio");

                    var offline = model(models, "hy4-preview");
                    assertThat(offline.catalog()).containsEntry("enabled", false);
                })
                .verifyComplete();

        var uri = ArgumentCaptor.forClass(URI.class);
        verify(http).getJson(
                uri.capture(), eq(Map.of("apiKey", "secret")), eq(Duration.ofMillis(30_000)));
        assertThat(uri.getValue())
                .isEqualTo(URI.create("https://tokenhub.tencentmaas.com/v1/models"));
    }

    @Test
    void rejectsCatalogPayloadsWithoutADataArray() {
        var provider = provider();
        when(http.getJson(any(), any(), any(Duration.class))).thenReturn(Mono.just("{}"));

        StepVerifier.create(provider.discover(
                        channel("https://tokenhub.tencentmaas.com"), Map.of("apiKey", "secret")))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("ai-provider-discovery-invalid-response");
                })
                .verify();
    }

    @Test
    void exposesTheStandardChatCompletionsProfileOnly() {
        var provider = provider();

        assertThat(provider.protocolProfile(AiProtocol.CHAT_COMPLETIONS))
                .isInstanceOf(StandardChatCompletionsProfile.class);
        assertThat(provider.protocolProfile(AiProtocol.MESSAGES)).isNull();
        assertThat(provider.protocolProfile(AiProtocol.RESPONSES)).isNull();
        assertThat(provider.protocolProfile(AiProtocol.SYSTEM_ONE)).isNull();
    }

    @Test
    void acceptsEveryCatalogModelIdentifier() {
        var provider = provider();

        assertThat(provider.acceptsModel("hy4")).isTrue();
        assertThat(provider.acceptsModel(" DeepSeek-V4-Pro ")).isTrue();
        assertThat(provider.acceptsModel("kinfra-text-embedding-0.6b")).isTrue();
        assertThat(provider.acceptsModel("hy-3d-3.6")).isTrue();
        assertThat(provider.acceptsModel("minimax-speech-2.8-hd")).isTrue();
        assertThat(provider.acceptsModel("minimax-music-v3.0")).isTrue();
        assertThat(provider.acceptsModel(null)).isFalse();
        assertThat(provider.acceptsModel("  ")).isFalse();
        assertThat(provider.supportsOpenAiCompatibleEmbedding()).isTrue();
    }

    @Test
    void exposesDocumentedModelsWithOfficialMetadata() {
        assertThat(provider().documentedModels())
                .extracting(AiProviderModel::modelId)
                .contains("vidu-video-q3-pro", "minimax-m3.1-flash");
    }

    private TokenHubProvider provider() {
        return new TokenHubProvider(http);
    }

    private static AiChannelEntity channel(String baseUrl) {
        var channel = new AiChannelEntity();
        channel.setProvider("tokenhub");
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
