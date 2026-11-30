package cn.tolim.pudans.core.creation.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import cn.tolim.pudans.contract.creation.GenerationTask;
import cn.tolim.pudans.infra.exception.ApiException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class GenerationParameterSchemaTest {

    @Test
    void doesNotTreatMediaOperationsAsSupportedModes() {
        var definition = Map.<String, Object>of(
                "operations",
                List.of("frame"),
                "mediaTypes",
                Map.of("video", Map.of("operations", List.of("text"))));

        var schema = GenerationParameterSchema.of(definition, GenerationTask.MediaType.VIDEO);

        assertThat(schema.supportedModes()).isEmpty();
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT, Map.of(), List.of()))
                .isInstanceOf(ApiException.class)
                .extracting(error -> ((ApiException) error).getCode())
                .isEqualTo("generation-model-mode-unsupported");
    }

    @Test
    void doesNotTreatRootOperationsAsSupportedModes() {
        var definition = Map.<String, Object>of(
                "operations", List.of("text"), "mediaTypes", Map.of("video", Map.of()));

        var schema = GenerationParameterSchema.of(definition, GenerationTask.MediaType.VIDEO);

        assertThat(schema.supportedModes()).isEmpty();
    }

    @Test
    void prefersSupportedModesDeclaredForTheMediaType() {
        var definition = Map.<String, Object>of(
                "supportedModes",
                List.of("frame"),
                "mediaTypes",
                Map.of("video", Map.of("supportedModes", List.of("text"))));

        var schema = GenerationParameterSchema.of(definition, GenerationTask.MediaType.VIDEO);

        assertThat(schema.supportedModes()).containsExactly(GenerationTask.Operation.TEXT);
    }

    @Test
    void fallsBackToRootSupportedModesWhenTheMediaTypeDeclaresNone() {
        var definition = Map.<String, Object>of(
                "supportedModes", List.of("frame"), "mediaTypes", Map.of("video", Map.of()));

        var schema = GenerationParameterSchema.of(definition, GenerationTask.MediaType.VIDEO);

        assertThat(schema.supportedModes()).containsExactly(GenerationTask.Operation.FRAME);
    }

    @Test
    void keepsExplicitVideoSettingsAndOnlyFillsMissingDefaults() {
        var schema = videoSchema(Map.of("resolution", "480P", "duration", 4));

        var normalized = schema.normalize(Map.of("resolution", "720P"));

        assertThat(normalized)
                .containsEntry("resolution", "720P")
                .containsEntry("duration", 4);
        schema.validate(GenerationTask.Operation.TEXT, normalized, List.of());
    }

    @Test
    void fillsLowestCostVideoSettingsWithoutDeclaredDefaults() {
        var schema = videoSchema(Map.of());

        var normalized = schema.normalize(Map.of());

        assertThat(normalized)
                .containsEntry("resolution", "480P")
                .containsEntry("duration", 4);
        schema.validate(GenerationTask.Operation.TEXT, normalized, List.of());
    }

    @Test
    void usesTheDeclaredDefaultResolutionInsteadOfTheLowestCostOption() {
        var schema = videoSchema(Map.of("resolution", "720P"));

        var normalized = schema.normalize(Map.of());

        assertThat(normalized)
                .containsEntry("resolution", "720P")
                .containsEntry("duration", 4);
        schema.validate(GenerationTask.Operation.TEXT, normalized, List.of());
    }

    @Test
    void usesTheDeclaredDefaultDurationInsteadOfTheDeclaredMinimum() {
        var schema = videoSchema(Map.of("duration", 8));

        var normalized = schema.normalize(Map.of());

        assertThat(normalized).containsEntry("duration", 8);
        schema.validate(GenerationTask.Operation.TEXT, normalized, List.of());
    }

    @Test
    void keepsAnExplicitHigherResolutionAndDuration() {
        var schema = videoSchema(Map.of());

        var normalized = schema.normalize(
                Map.of("resolution", "720P", "duration", 8));

        assertThat(normalized)
                .containsEntry("resolution", "720P")
                .containsEntry("duration", 8);
        schema.validate(GenerationTask.Operation.TEXT, normalized, List.of());
    }

    @Test
    void keepsABlankExplicitResolutionAndFailsValidation() {
        var schema = videoSchema(Map.of());

        var normalized = schema.normalize(Map.of("resolution", "  "));

        assertThat(normalized)
                .containsEntry("resolution", "  ")
                .containsEntry("duration", 4);
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT, normalized, List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode()).isEqualTo("generation-resolution-invalid");
                });
    }

    @Test
    void rejectsVideoWithoutADeclaredResolutionCapability() {
        var schema = videoSchema(
                Map.of("resolution", "720P"),
                Map.of("duration", Map.of("type", "number", "min", 4, "max", 8)));

        var normalized = schema.normalize(Map.of());

        assertThat(normalized).doesNotContainKey("resolution");
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT, normalized, List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode()).isEqualTo("generation-resolution-invalid");
                });
    }

    @Test
    void rejectsVideoWithoutADeclaredDurationCapability() {
        var schema = videoSchema(
                Map.of("duration", 8),
                Map.of("resolution", Map.of(
                        "type", "string", "enum", List.of("480P", "720P"))));

        var normalized = schema.normalize(Map.of());

        assertThat(normalized).doesNotContainKey("duration");
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT, normalized, List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode()).isEqualTo("generation-duration-invalid");
                });
    }

    @Test
    void removesUndeclaredProviderDefaultsInsteadOfBillingThem() {
        var schema = videoSchema(
                Map.of("resolution", "720P", "duration", 8), Map.of());

        var normalized = schema.normalize(Map.of());

        assertThat(normalized)
                .doesNotContainKey("resolution")
                .doesNotContainKey("duration");
    }

    @Test
    void choosesTheLowestNumericResolutionRegardlessOfDeclarationOrder() {
        var schema = videoSchema(
                Map.of(),
                Map.of(
                        "resolution", Map.of(
                                "type", "string",
                                "enum", List.of("1080P", "720P", "480P")),
                        "duration", Map.of("type", "number", "min", 4, "max", 8)));

        var normalized = schema.normalize(Map.of());

        assertThat(normalized).containsEntry("resolution", "480P");
    }

    @Test
    void keepsDeclarationOrderWhenResolutionOptionsHaveNoNumericWeight() {
        var schema = videoSchema(
                Map.of(),
                Map.of(
                        "resolution", Map.of(
                                "type", "string", "enum", List.of("standard", "high")),
                        "duration", Map.of("type", "number", "min", 4, "max", 8)));

        var normalized = schema.normalize(Map.of());

        assertThat(normalized).containsEntry("resolution", "standard");
    }

    @Test
    void usesTheDeclaredImageResolutionInsteadOfTheLowestCostOption() {
        var schema = GenerationParameterSchema.of(
                Map.<String, Object>of(
                        "mediaTypes",
                        Map.of("image", Map.of(
                                "supportedModes", List.of("text"),
                                "defaults", Map.of("resolution", "4K"),
                                "parameters", Map.of(
                                        "resolution", Map.of(
                                                "type", "string",
                                                "enum", List.of("4K", "1K", "2K")))))),
                GenerationTask.MediaType.IMAGE);

        var normalized = schema.normalize(Map.of());

        assertThat(normalized)
                .containsEntry("resolution", "4K")
                .doesNotContainKey("duration");
        schema.validate(GenerationTask.Operation.TEXT, normalized, List.of());
    }

    @Test
    void usesTheDeclaredAudioDurationInsteadOfTheDeclaredMinimum() {
        var schema = audioSchema(Map.of(
                "supportedModes", List.of("text"),
                "defaults", Map.of("duration", 30),
                "parameters", Map.of(
                        "duration", Map.of("type", "number", "min", 5, "max", 30))));

        var normalized = schema.normalize(Map.of());

        assertThat(normalized).containsEntry("duration", 30);
        schema.validate(GenerationTask.Operation.TEXT, normalized, List.of());
    }

    @Test
    void acceptsDeclaredAllowedValuesOutsideTheRange() {
        var schema = videoSchema(
                Map.of("resolution", "480P", "duration", 5),
                Map.of(
                        "resolution", Map.of(
                                "type", "string",
                                "enum", List.of("480P", "720P")),
                        "duration", Map.of(
                                "type", "integer",
                                "min", 2,
                                "max", 30,
                                "default", 5,
                                "allowed", List.of(-1))));

        schema.validate(
                GenerationTask.Operation.TEXT,
                schema.normalize(Map.of("duration", -1)),
                List.of());
        schema.validate(
                GenerationTask.Operation.TEXT,
                schema.normalize(Map.of("duration", 30)),
                List.of());
        for (var duration : List.of(0, 1, 31)) {
            assertThatThrownBy(() -> schema.validate(
                            GenerationTask.Operation.TEXT,
                            schema.normalize(Map.of("duration", duration)),
                            List.of()))
                    .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                            .isEqualTo("generation-duration-invalid"));
        }
    }

    @Test
    void fillsQuantityOnlyWhenTheParameterIsDeclared() {
        var image = GenerationParameterSchema.of(
                Map.<String, Object>of(
                        "supportedModes", List.of("text"),
                        "parameters", Map.of("quantity", Map.of("type", "integer", "min", 1, "max", 6))),
                GenerationTask.MediaType.IMAGE);
        var video = videoSchema(Map.of());

        assertThat(image.normalize(Map.of())).containsEntry("quantity", 1);
        assertThat(video.normalize(Map.of())).doesNotContainKeys("quantity", "n");
    }

    @Test
    void keepsDefinedDefaultsAheadOfParameterLevelDefaults() {
        var schema = videoSchema(
                Map.of("duration", 8),
                Map.of(
                        "resolution", Map.of(
                                "type", "string",
                                "enum", List.of("480P", "720P")),
                        "duration", Map.of(
                                "type", "integer",
                                "min", 4,
                                "max", 15,
                                "default", 4)));

        assertThat(schema.normalize(Map.of())).containsEntry("duration", 8);
    }

    @Test
    void rejectsAMissingRequiredVoiceIdDeclaredByTheAudioSchema() {
        var schema = audioSchema(Map.of(
                "supportedModes", List.of("speech"),
                "parameters", Map.of("voiceId", Map.of("type", "string", "required", true))));

        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.SPEECH, Map.of(), List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getStatusCode().value()).isEqualTo(400);
                    assertThat(error.getCode()).isEqualTo("generation-voice-required");
                });
        schema.validate(
                GenerationTask.Operation.SPEECH,
                Map.of("voiceId", UUID.randomUUID().toString()),
                List.of());
    }

    @Test
    void rejectsAnUndeclaredVoiceId() {
        var schema = audioSchema(Map.of("supportedModes", List.of("speech")));

        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.SPEECH,
                        Map.of("voiceId", UUID.randomUUID().toString()),
                        List.of()))
                .isInstanceOf(ApiException.class)
                .extracting(error -> ((ApiException) error).getCode())
                .isEqualTo("generation-parameter-unsupported");
    }

    @Test
    void rejectsANonTextVoiceId() {
        var schema = audioSchema(Map.of(
                "supportedModes", List.of("speech"),
                "parameters", Map.of("voiceId", Map.of("type", "string"))));

        for (var value : List.of(42, "", "  ")) {
            assertThatThrownBy(() -> schema.validate(
                            GenerationTask.Operation.SPEECH,
                            Map.of("voiceId", value),
                            List.of()))
                    .isInstanceOf(ApiException.class)
                    .extracting(error -> ((ApiException) error).getCode())
                    .isEqualTo("voice-id-invalid");
        }
    }

    @Test
    void usesTheDeclaredQuantityBoundsInsteadOfAFixedRange() {
        var definition = Map.<String, Object>of(
                "supportedModes",
                List.of("text"),
                "parameters",
                Map.of("quantity", Map.of(
                        "type", "integer", "min", 1, "max", 16, "default", 1)));

        var schema = GenerationParameterSchema.of(
                definition, GenerationTask.MediaType.IMAGE);

        schema.validate(
                GenerationTask.Operation.TEXT,
                schema.normalize(Map.of("quantity", 16)),
                List.of());
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("quantity", 17)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode()).isEqualTo("generation-quantity-invalid");
                    assertThat(error.getMessage()).contains("1 到 16");
                });
    }

    @Test
    void rejectsQuantitiesWithoutDeclaredBounds() {
        var definition = Map.<String, Object>of(
                "supportedModes",
                List.of("text"),
                "parameters",
                Map.of("quantity", Map.of("type", "integer", "default", 1)));

        var schema = GenerationParameterSchema.of(
                definition, GenerationTask.MediaType.IMAGE);

        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("quantity", 1)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode()).isEqualTo("generation-quantity-invalid");
                    assertThat(error.getMessage()).contains("未声明生成数量范围");
                });
    }

    @Test
    void usesTheDeclaredReferenceBoundsInsteadOfAFixedRange() {
        var definition = Map.<String, Object>of(
                "supportedModes",
                List.of("edit"),
                "limits",
                Map.of("referenceCount", Map.of("min", 1, "max", 16)));

        var schema = GenerationParameterSchema.of(
                definition, GenerationTask.MediaType.IMAGE);

        schema.validate(GenerationTask.Operation.EDIT, Map.of(), assetIds(16));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.EDIT, Map.of(), assetIds(17)))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode())
                            .isEqualTo("generation-reference-count-invalid");
                    assertThat(error.getMessage()).contains("1 到 16");
                });
    }

    @Test
    void rejectsReferenceModesWithoutDeclaredReferenceBounds() {
        var definition = Map.<String, Object>of(
                "supportedModes", List.of("edit"));

        var schema = GenerationParameterSchema.of(
                definition, GenerationTask.MediaType.IMAGE);

        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.EDIT, Map.of(), List.of("asset-1")))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode())
                            .isEqualTo("generation-reference-count-invalid");
                    assertThat(error.getMessage()).contains("未声明参考素材数量范围");
                });
    }

    @Test
    void requiresDeclaredReferenceBoundsForEveryInputMode() {
        var definition = Map.<String, Object>of(
                "supportedModes", List.of("upscale"));

        var schema = GenerationParameterSchema.of(
                definition, GenerationTask.MediaType.IMAGE);

        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.UPSCALE, Map.of(), List.of("asset-1")))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode())
                            .isEqualTo("generation-reference-count-invalid");
                    assertThat(error.getMessage()).contains("未声明参考素材数量范围");
                });
    }

    @Test
    void acceptsACompleteMediaParameterDefinition() {
        var definition = Map.<String, Object>of(
                "mediaTypes",
                Map.of("video", Map.of(
                        "supportedModes", List.of("text", "reference", "frame"),
                        "defaults", Map.of("resolution", "480P", "duration", 4),
                        "parameters", Map.of(
                                "resolution", Map.of(
                                        "type", "enum",
                                        "enum", List.of("480P", "720P")),
                                "duration", Map.of(
                                        "type", "integer",
                                        "min", 4,
                                        "max", 80,
                                        "default", 4)),
                        "limits", Map.of(
                                "referenceCount", Map.of("min", 1, "max", 10)))));

        GenerationParameterSchema.validateDefinition(definition);
    }

    @Test
    void acceptsEmptyParameterDefinitions() {
        GenerationParameterSchema.validateDefinition(Map.of());
        GenerationParameterSchema.validateDefinition(null);
    }

    @Test
    void rejectsUnknownSupportedModes() {
        var definition = Map.<String, Object>of(
                "mediaTypes",
                Map.of("video", Map.of("supportedModes", List.of("teleport"))));

        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(definition))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode())
                            .isEqualTo("ai-model-supported-modes-invalid");
                    assertThat(error.getMessage()).contains("teleport");
                });
    }

    @Test
    void rejectsUnknownMediaTypes() {
        var definition = Map.<String, Object>of(
                "mediaTypes", Map.of("document", Map.of()));

        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(definition))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode())
                            .isEqualTo("ai-model-media-type-invalid");
                    assertThat(error.getMessage()).contains("document");
                });
    }

    @Test
    void rejectsParameterRangesWhereMinimumExceedsMaximum() {
        var definition = Map.<String, Object>of(
                "mediaTypes",
                Map.of("video", Map.of(
                        "parameters", Map.of(
                                "duration", Map.of(
                                        "type", "integer",
                                        "min", 8,
                                        "max", 4)))));

        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(definition))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode())
                            .isEqualTo("ai-model-parameter-definition-invalid");
                    assertThat(error.getMessage()).contains("duration");
                });
    }

    @Test
    void rejectsDefaultsOutsideTheDeclaredRange() {
        var definition = Map.<String, Object>of(
                "mediaTypes",
                Map.of("video", Map.of(
                        "defaults", Map.of("duration", 2),
                        "parameters", Map.of(
                                "resolution", Map.of(
                                        "type", "string",
                                        "enum", List.of("480P")),
                                "duration", Map.of(
                                        "type", "integer",
                                        "min", 4,
                                        "max", 8,
                                        "default", 4)))));

        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(definition))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode())
                            .isEqualTo("ai-model-parameter-default-invalid");
                    assertThat(error.getMessage()).contains("duration");
                });
    }

    @Test
    void rejectsEnumDefaultsThatAreNotDeclaredOptions() {
        var definition = Map.<String, Object>of(
                "mediaTypes",
                Map.of("image", Map.of(
                        "parameters", Map.of(
                                "ratio", Map.of(
                                        "type", "enum",
                                        "enum", List.of("1:1", "16:9"),
                                        "default", "auto")))));

        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(definition))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("ai-model-parameter-default-invalid"));
    }

    @Test
    void rejectsDefaultsWithoutADeclaredParameter() {
        var definition = Map.<String, Object>of(
                "mediaTypes",
                Map.of("image", Map.of("defaults", Map.of("ratio", "1:1"))));

        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(definition))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode())
                            .isEqualTo("ai-model-parameter-default-invalid");
                    assertThat(error.getMessage()).contains("ratio");
                });
    }

    @Test
    void rejectsUnsupportedParameterTypes() {
        var definition = Map.<String, Object>of(
                "mediaTypes",
                Map.of("video", Map.of(
                        "parameters", Map.of(
                                "duration", Map.of("type", "timestamp")))));

        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(definition))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("ai-model-parameter-definition-invalid"));
    }

    @Test
    void rejectsNonNumericReferenceLimits() {
        var definition = Map.<String, Object>of(
                "mediaTypes",
                Map.of("video", Map.of(
                        "parameters", Map.of(
                                "resolution", Map.of(
                                        "type", "string",
                                        "enum", List.of("480P")),
                                "duration", Map.of(
                                        "type", "number",
                                        "min", 4,
                                        "max", 8)),
                        "limits", Map.of(
                                "referenceCount", Map.of("min", "one", "max", 10)))));

        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(definition))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("ai-model-parameter-limits-invalid"));
    }

    @Test
    void acceptsChatModelsThatDeclareParameterNamesWithoutDefinitions() {
        var definition = Map.<String, Object>of(
                "parameters", List.of("temperature", "top_p"));

        GenerationParameterSchema.validateDefinition(definition);
    }

    @Test
    void rejectsVideoSchemasWithoutResolutionOrDuration() {
        var withoutResolution = Map.<String, Object>of(
                "mediaTypes",
                Map.of("video", Map.of(
                        "parameters", Map.of(
                                "duration", Map.of(
                                        "type", "integer",
                                        "min", 4,
                                        "max", 8)))));
        var withoutDuration = Map.<String, Object>of(
                "mediaTypes",
                Map.of("video", Map.of(
                        "parameters", Map.of(
                                "resolution", Map.of(
                                        "type", "enum",
                                        "enum", List.of("480P", "720P"))))));

        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(withoutResolution))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode())
                            .isEqualTo("ai-model-parameter-definition-invalid");
                    assertThat(error.getMessage()).contains("resolution");
                });
        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(withoutDuration))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode())
                            .isEqualTo("ai-model-parameter-definition-invalid");
                    assertThat(error.getMessage()).contains("duration");
                });
    }

    @Test
    void rejectsNullParameterNamesAndDefinitions() {
        var nullName = new java.util.LinkedHashMap<String, Object>();
        nullName.put(null, Map.of("type", "string"));
        var nullDefinition = new java.util.LinkedHashMap<String, Object>();
        nullDefinition.put("resolution", null);

        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(
                        Map.of("parameters", nullName)))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("ai-model-parameter-definition-invalid"));
        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(
                        Map.of("parameters", nullDefinition)))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("ai-model-parameter-definition-invalid"));
    }

    @Test
    void rejectsNullSupportedModes() {
        var modes = new ArrayList<String>();
        modes.add(null);
        var definition = Map.<String, Object>of("supportedModes", modes);

        assertThatThrownBy(() -> GenerationParameterSchema.validateDefinition(definition))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("ai-model-parameter-schema-invalid"));
    }

    private static List<String> assetIds(int count) {
        var ids = new ArrayList<String>();
        for (var index = 0; index < count; index++) {
            ids.add("asset-" + index);
        }
        return List.copyOf(ids);
    }

    private static GenerationParameterSchema audioSchema(Map<String, Object> media) {
        return GenerationParameterSchema.of(
                Map.<String, Object>of("mediaTypes", Map.of("audio", media)),
                GenerationTask.MediaType.AUDIO);
    }

    private static GenerationParameterSchema videoSchema(Map<String, Object> defaults) {
        return videoSchema(defaults, defaultVideoParameters());
    }

    private static GenerationParameterSchema videoSchema(
            Map<String, Object> defaults, Map<String, Object> parameters) {
        return GenerationParameterSchema.of(
                Map.<String, Object>of(
                        "mediaTypes",
                        Map.of("video", Map.of(
                                "supportedModes", List.of("text"),
                                "defaults", defaults,
                                "parameters", parameters))),
                GenerationTask.MediaType.VIDEO);
    }

    private static Map<String, Object> defaultVideoParameters() {
        return Map.of(
                "resolution", Map.of(
                        "type", "string",
                        "enum", List.of("480P", "720P")),
                "duration", Map.of("type", "number", "min", 4, "max", 8));
    }
}
