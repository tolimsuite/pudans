package cn.tolim.pudans.core.ai.provider.tokenhub;

import static org.assertj.core.api.Assertions.assertThat;

import cn.tolim.pudans.contract.ai.AiModelType;
import cn.tolim.pudans.core.ai.provider.AiProviderModel;
import java.util.List;
import org.junit.jupiter.api.Test;

class TokenHubCatalogTest {

    @Test
    void exposesOfficialVideoMetadata() {
        var model = documented("vidu-video-q3-pro");

        assertThat(model).isNotNull();
        assertThat(model.modelType()).isEqualTo(AiModelType.VIDEO);
        assertThat(model.displayName()).isEqualTo("Vidu-Video-q3.0-pro");
        assertThat(model.inputModalities()).containsExactly("text", "image");
        assertThat(model.outputModalities()).containsExactly("video");
        assertThat(model.features()).contains("video-generation");
        assertThat(model.catalog()).containsEntry("taskTypes", List.of("文生视频", "图生视频"));
        assertThat(model.catalog()).containsEntry("defaultConcurrency", 5);
        assertThat(model.catalog().get("description")).asString().isNotBlank();
    }

    @Test
    void exposesOfficialLanguageLimits() {
        var model = documented("minimax-m3.1-flash");

        assertThat(model).isNotNull();
        assertThat(model.modelType()).isEqualTo(AiModelType.CHAT);
        assertThat(model.contextWindow()).isEqualTo(1_000_000);
        assertThat(model.maxOutputTokens()).isEqualTo(512_000);
        assertThat(model.inputModalities()).contains("text", "image", "video");
        assertThat(model.features()).contains("reasoning", "tools", "vision");
        assertThat(model.catalog()).containsEntry("maxInputTokens", 1_000_000);
    }

    @Test
    void marksRetiredAliasesWithoutLosingMetadata() {
        var model = documented("vd-video-q3-pro");

        assertThat(model).isNotNull();
        assertThat(model.modelType()).isEqualTo(AiModelType.VIDEO);
        assertThat(model.catalog()).containsEntry("retired", true);
        assertThat(model.catalog()).containsEntry("enabled", false);
        assertThat(model.catalog()).containsEntry("adaptationStatus", "RETIRED");
        assertThat(model.catalog()).containsEntry("taskTypes", List.of("文生视频", "图生视频"));
    }

    @Test
    void consolidatesOfficialModelAliases() {
        var model = documented("hy-mt3-pro");

        assertThat(model).isNotNull();
        assertThat(model.catalog()).containsEntry("aliases", List.of("hy-mt2-pro"));
        assertThat(documented("hy-mt2-pro")).isNull();
    }

    private static AiProviderModel documented(String modelId) {
        return TokenHubCatalog.documentedModels().stream()
                .filter(model -> model.modelId().equalsIgnoreCase(modelId))
                .findFirst()
                .orElse(null);
    }
}
