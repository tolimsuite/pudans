package cn.tolim.pudans.core.ai.endpoint;

import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.dto.AiProviderCapability;
import cn.tolim.pudans.contract.ai.dto.AiProviderDescriptor;
import cn.tolim.pudans.contract.ai.dto.AiProviderModelDescriptor;
import cn.tolim.pudans.core.ai.provider.AiProviders;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.web.reactive.server.WebTestClient;

@ExtendWith(MockitoExtension.class)
class AiProviderEndpointTest {

    @Mock
    AiProviders providers;

    private WebTestClient client;

    @BeforeEach
    void setUp() {
        var endpoint = new AiProviderEndpoint(providers);
        client = WebTestClient.bindToRouterFunction(endpoint.endpoint()).build();
    }

    @Test
    void listsTheBuiltInProviderCatalog() {
        when(providers.list()).thenReturn(List.of(new AiProviderDescriptor(
                "deepseek",
                "DeepSeek",
                "DeepSeek",
                "https://www.deepseek.com",
                "https://api-docs.deepseek.com",
                "https://api.deepseek.com",
                "openai-compatible",
                List.of("openai-compatible"),
                List.of("chat"),
                List.of("deepseek"),
                false,
                List.of(new AiProviderCapability("chat", "对话", AiProviderCapability.AVAILABLE)))));

        client.get()
                .uri("/aiproviders")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.length()")
                .isEqualTo(1)
                .jsonPath("$[0].provider")
                .isEqualTo("deepseek")
                .jsonPath("$[0].capabilities[0].code")
                .isEqualTo("chat");
    }

    @Test
    void listsTheDocumentedModelsOfBuiltInProviders() {
        when(providers.documentedModels()).thenReturn(List.of(new AiProviderModelDescriptor(
                "dashscope",
                "阿里云百炼",
                "wan3.0-video",
                "万相 3.0 视频生成",
                "万相 3.0 视频生成，当前适配文生视频、参考图生成与首尾帧生成。",
                "video",
                "provider-documented",
                true,
                null,
                null,
                null,
                List.of("text", "image", "video", "audio"),
                List.of("video"),
                List.of("video-generation"),
                java.util.Map.of(),
                java.util.Map.of("provider", "dashscope", "model", "wan3.0-video"))));

        client.get()
                .uri("/aiproviders/-/models")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.length()")
                .isEqualTo(1)
                .jsonPath("$[0].provider")
                .isEqualTo("dashscope")
                .jsonPath("$[0].modelId")
                .isEqualTo("wan3.0-video")
                .jsonPath("$[0].modelType")
                .isEqualTo("video")
                .jsonPath("$[0].enabled")
                .isEqualTo(true);
    }
}
