package cn.tolim.pudans.core.ai.provider.dashscope;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import cn.tolim.pudans.contract.ai.AiModelType;
import cn.tolim.pudans.contract.creation.GenerationTask;
import cn.tolim.pudans.core.ai.provider.AiProviderModel;
import cn.tolim.pudans.core.creation.provider.GenerationParameterSchema;
import cn.tolim.pudans.infra.exception.ApiException;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class DashScopeCatalogTest {

    @Test
    void documentsOnlyVerifiedDashScopeMediaModels() {
        var models = DashScopeCatalog.documentedModels();

        assertThat(models)
                .extracting(AiProviderModel::modelId)
                .containsExactly(
                        "wan3.0-video",
                        "wan3.0-video-prime",
                        "happywan-prime",
                        "qwen-image-2.0-pro",
                        "qwen-image-3.0-pro",
                        "qwen-audio-3.1-tts-plus",
                        "qwen-audio-3.1-tts-flash");
        assertThat(models).allSatisfy(model -> {
            assertThat(model.source()).isEqualTo("provider-documented");
            assertThat(model.catalog()).containsEntry("source", "provider-documented");
            assertThat(model.catalog()).doesNotContainKeys("price", "pricing", "releasedAt");
        });
        assertThat(models)
                .extracting(model -> model.modelType().value())
                .containsExactly("video", "video", "video", "image", "image", "audio", "audio");
    }

    @Test
    void declaresHappyWanPrimeVideoModesParametersAndLimits() {
        var schema = GenerationParameterSchema.of(
                documented("happywan-prime").parameterSchema(), GenerationTask.MediaType.VIDEO);

        assertThat(schema.supportedModes())
                .containsExactlyInAnyOrder(
                        GenerationTask.Operation.TEXT,
                        GenerationTask.Operation.REFERENCE,
                        GenerationTask.Operation.FRAME,
                        GenerationTask.Operation.EDIT,
                        GenerationTask.Operation.MOTION,
                        GenerationTask.Operation.CONTINUE);
        assertThat(schema.normalize(Map.of()))
                .containsEntry("resolution", "1080P")
                .containsEntry("duration", 5)
                .containsEntry("ratio", "adaptive")
                .containsEntry("audio", true);

        schema.validate(GenerationTask.Operation.TEXT, schema.normalize(Map.of()), List.of());
        schema.validate(
                GenerationTask.Operation.TEXT,
                schema.normalize(Map.of("duration", 45, "ratio", "21:9")),
                List.of());
        schema.validate(
                GenerationTask.Operation.EDIT,
                schema.normalize(Map.of("duration", 10)),
                List.of("asset-1"));
        schema.validate(
                GenerationTask.Operation.CONTINUE,
                schema.normalize(Map.of()),
                List.of("asset-1"));
        schema.validate(
                GenerationTask.Operation.FRAME,
                schema.normalize(Map.of("frameRole", "last")),
                List.of("asset-1"));
        schema.validate(
                GenerationTask.Operation.MOTION,
                schema.normalize(Map.of()),
                List.of("asset-1", "asset-2"));
        schema.validate(
                GenerationTask.Operation.REFERENCE,
                schema.normalize(Map.of()),
                IntStream.range(0, 70)
                        .mapToObj(index -> "asset-" + index)
                        .toList());
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("duration", 46)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-duration-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.REFERENCE,
                        schema.normalize(Map.of()),
                        IntStream.range(0, 71)
                                .mapToObj(index -> "asset-" + index)
                                .toList()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-reference-count-invalid"));
    }

    @Test
    void declaresTheVideoModesThatTheGatewayReallySubmits() {
        var schema = GenerationParameterSchema.of(
                documented("wan3.0-video").parameterSchema(), GenerationTask.MediaType.VIDEO);

        assertThat(schema.supportedModes())
                .containsExactlyInAnyOrder(
                        GenerationTask.Operation.TEXT,
                        GenerationTask.Operation.REFERENCE,
                        GenerationTask.Operation.FRAME);
        assertThat(schema.normalize(Map.of()))
                .containsEntry("resolution", "1080P")
                .containsEntry("duration", 5)
                .containsEntry("ratio", "adaptive")
                .containsEntry("audio", true);

        schema.validate(GenerationTask.Operation.TEXT, schema.normalize(Map.of()), List.of());
        schema.validate(
                GenerationTask.Operation.TEXT,
                schema.normalize(Map.of("duration", -1)),
                List.of());
        schema.validate(
                GenerationTask.Operation.TEXT,
                schema.normalize(Map.of("ratio", "21:9")),
                List.of());
        schema.validate(
                GenerationTask.Operation.REFERENCE,
                schema.normalize(Map.of()),
                List.of("asset-1"));
        schema.validate(
                GenerationTask.Operation.FRAME,
                schema.normalize(Map.of()),
                List.of("asset-1"));
        schema.validate(
                GenerationTask.Operation.FRAME,
                schema.normalize(Map.of()),
                List.of("asset-1", "asset-2"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.EDIT,
                        schema.normalize(Map.of()),
                        List.of("asset-1")))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-model-mode-unsupported"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.FRAME,
                        schema.normalize(Map.of()),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-frame-inputs-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.FRAME,
                        schema.normalize(Map.of()),
                        List.of("asset-1", "asset-2", "asset-3")))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-frame-inputs-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("duration", 1)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-duration-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("duration", 31)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-duration-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("ratio", "2:1")),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-ratio-invalid"));
    }

    @Test
    void declaresImageTextGenerationWithinTheOfficialOutputLimit() {
        var schema = GenerationParameterSchema.of(
                documented("qwen-image-3.0-pro").parameterSchema(),
                GenerationTask.MediaType.IMAGE);

        assertThat(schema.supportedModes()).containsExactly(GenerationTask.Operation.TEXT);
        assertThat(schema.normalize(Map.of()))
                .doesNotContainKey("size")
                .doesNotContainKey("ratio")
                .containsEntry("quantity", 1);

        schema.validate(
                GenerationTask.Operation.TEXT,
                schema.normalize(Map.of("size", "1536*1024")),
                List.of());
        schema.validate(
                GenerationTask.Operation.TEXT,
                schema.normalize(Map.of("quantity", 6)),
                List.of());
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("quantity", 7)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-quantity-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("ratio", "1:1")),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-parameter-unsupported"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.EDIT,
                        schema.normalize(Map.of()),
                        List.of("asset-1")))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-model-mode-unsupported"));
    }

    @Test
    void declaresImageEditWithOrderedInputReferences() {
        var schema = GenerationParameterSchema.of(
                documented("qwen-image-2.0-pro").parameterSchema(),
                GenerationTask.MediaType.IMAGE);

        assertThat(schema.supportedModes())
                .containsExactlyInAnyOrder(
                        GenerationTask.Operation.TEXT,
                        GenerationTask.Operation.EDIT);
        assertThat(schema.normalize(Map.of()))
                .doesNotContainKey("size")
                .doesNotContainKey("ratio")
                .containsEntry("quantity", 1);

        schema.validate(
                GenerationTask.Operation.EDIT,
                schema.normalize(Map.of()),
                List.of("asset-1"));
        schema.validate(
                GenerationTask.Operation.EDIT,
                schema.normalize(Map.of("quantity", 6)),
                List.of("asset-1", "asset-2", "asset-3"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.EDIT,
                        schema.normalize(Map.of()),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-reference-count-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.EDIT,
                        schema.normalize(Map.of()),
                        List.of("asset-1", "asset-2", "asset-3", "asset-4")))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-reference-count-invalid"));
    }

    @Test
    void declaresSpeechWithARequiredVoiceAndNonStreamingWavOutput() {
        var schema = GenerationParameterSchema.of(
                documented("qwen-audio-3.1-tts-flash").parameterSchema(),
                GenerationTask.MediaType.AUDIO);

        assertThat(schema.supportedModes()).containsExactly(GenerationTask.Operation.SPEECH);
        assertThat(schema.normalize(Map.of()))
                .containsEntry("format", "wav")
                .containsEntry("rate", 1.0)
                .containsEntry("volume", 50)
                .doesNotContainKey("language");
        schema.validate(
                GenerationTask.Operation.SPEECH,
                schema.normalize(Map.of(
                        "voiceId", "longanhuan_v3.1",
                        "rate", 0.5,
                        "volume", 0,
                        "language", "zh",
                        "instruction", "平静地朗读")),
                List.of());
        schema.validate(
                GenerationTask.Operation.SPEECH,
                schema.normalize(Map.of(
                        "voiceId", "longanhuan_v3.1",
                        "rate", 2.0,
                        "volume", 100)),
                List.of());
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.SPEECH,
                        schema.normalize(Map.of("voiceId", "longanhuan_v3.1", "format", "mp3")),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-parameter-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.SPEECH,
                        schema.normalize(Map.of("voiceId", "longanhuan_v3.1", "rate", 0.4)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-parameter-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.SPEECH,
                        schema.normalize(Map.of("voiceId", "longanhuan_v3.1", "volume", 101)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-parameter-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.SPEECH,
                        schema.normalize(Map.of("voiceId", "longanhuan_v3.1", "volume", 50.5)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-parameter-invalid"));
    }

    @Test
    void declaresTheDocumentedSynthesisLanguagesAndFlashOnlyOtherLanguage() {
        assertThat(audioLanguages(documented("qwen-audio-3.1-tts-flash")))
                .contains(
                        "zh", "en", "fr", "de", "ja", "ko", "ru", "pt",
                        "th", "id", "vi", "es", "it", "ms", "fil", "ar", "other");
        assertThat(audioLanguages(documented("qwen-audio-3.1-tts-plus")))
                .contains("zh", "en", "fr", "de", "ja", "ko", "ru", "pt", "th", "id", "vi", "es", "it", "ms", "fil", "ar")
                .doesNotContain("other");
    }

    @Test
    void enrichesAProviderListedModelWithTheDocumentedSchema() {
        var enriched = DashScopeCatalog.enrich(
                new AiProviderModel("wan3.0-video", "wan3.0-video", AiModelType.VIDEO, "provider"));

        assertThat(enriched.displayName()).isEqualTo("万相 3.0 视频生成");
        assertThat(enriched.parameterSchema()).isNotEmpty();
        assertThat(enriched.inputModalities()).containsExactly("text", "image", "video", "audio");
    }

    @Test
    void leavesUndocumentedMediaModelsWithoutGenerationSchema() {
        var enriched = DashScopeCatalog.enrich(
                new AiProviderModel("wan2.7-t2v", "wan2.7-t2v", AiModelType.VIDEO, "provider"));

        assertThat(enriched.parameterSchema()).isEmpty();
        assertThat(enriched.source()).isEqualTo("provider");
    }

    private static AiProviderModel documented(String modelId) {
        return DashScopeCatalog.documentedModels().stream()
                .filter(model -> model.modelId().equals(modelId))
                .findFirst()
                .orElseThrow();
    }

    private static List<String> audioLanguages(AiProviderModel model) {
        var mediaTypes = (Map<?, ?>) model.parameterSchema().get("mediaTypes");
        var audio = mediaTypes == null ? null : (Map<?, ?>) mediaTypes.get("audio");
        var parameters = audio == null ? null : (Map<?, ?>) audio.get("parameters");
        var language = parameters == null ? null : (Map<?, ?>) parameters.get("language");
        return language == null || !(language.get("enum") instanceof List<?> values)
                ? List.of()
                : values.stream().map(String::valueOf).toList();
    }
}
