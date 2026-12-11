package cn.tolim.pudans.core.ai.provider;

import static org.assertj.core.api.Assertions.assertThat;

import cn.tolim.pudans.core.ai.provider.dashscope.DashScopeProvider;
import cn.tolim.pudans.core.ai.provider.deepseek.DeepSeekProvider;
import cn.tolim.pudans.core.ai.provider.minimax.MiniMaxProvider;
import cn.tolim.pudans.core.ai.provider.tokenhub.TokenHubProvider;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class AiProvidersTest {

    @Mock
    AiProviderHttp http;

    @Test
    void resolvesConfiguredProvidersWithoutADedicatedBean() {
        var providers = new AiProviders(List.of(), http);

        var provider = providers.require("custom");

        assertThat(provider.id()).isEqualTo("custom");
        assertThat(provider.descriptor().defaultProtocol()).isEqualTo("chat-completions");
        assertThat(provider.resolveBaseUrl("https://api.example.com/v1"))
                .isEqualTo("https://api.example.com/v1");
    }

    @Test
    void aggregatesOnlyDocumentedModelsDeclaredByBuiltInProviders() {
        var providers = new AiProviders(
                List.of(
                        new DeepSeekProvider(http),
                        new MiniMaxProvider(http),
                        new DashScopeProvider(http),
                        new TokenHubProvider(http)),
                http);

        var models = providers.documentedModels();
        var tokenHubModels = new TokenHubProvider(http).documentedModels();

        assertThat(models).hasSize(14 + tokenHubModels.size());
        assertThat(models).extracting(model -> model.provider() + "/" + model.modelId())
                .contains(
                        "minimax/MiniMax-M3.1-Flash",
                        "minimax/MiniMax-H3",
                        "minimax/MiniMax-H3-Highspeed",
                        "minimax/MiniMax-H3-Lite",
                        "minimax/MiniMax-H3-Max",
                        "minimax/MiniMax-H3-Image",
                        "minimax/MiniMax-H3-Image-Highspeed",
                        "dashscope/wan3.0-video",
                        "dashscope/wan3.0-video-prime",
                        "dashscope/happywan-prime",
                        "dashscope/qwen-image-2.0-pro",
                        "dashscope/qwen-image-3.0-pro",
                        "dashscope/qwen-audio-3.1-tts-plus",
                        "dashscope/qwen-audio-3.1-tts-flash",
                        "tokenhub/vidu-video-q3-pro",
                        "tokenhub/minimax-m3.1-flash");
        assertThat(models).extracting(model -> model.provider()).contains("minimax", "dashscope", "tokenhub");
        assertThat(models).filteredOn(model -> "RETIRED".equals(model.adaptationStatus())).isNotEmpty();
    }

}
