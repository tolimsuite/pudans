package cn.tolim.pudans.core.ai.provider.minimax;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.AiModelType;
import cn.tolim.pudans.contract.creation.GenerationTask;
import cn.tolim.pudans.core.ai.protocol.AiProtocol;
import cn.tolim.pudans.core.ai.provider.AiProviderAuth;
import cn.tolim.pudans.core.ai.provider.AiProviderHttp;
import cn.tolim.pudans.core.ai.provider.AiProviderModel;
import cn.tolim.pudans.core.creation.provider.GenerationParameterSchema;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelEntity;
import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class MiniMaxProviderTest {

    private static final String CATALOG = """
            {
              "object": "list",
              "data": [
                {
                  "id": "MiniMax-M3.1-Flash",
                  "object": "model",
                  "created": 1789556118,
                  "owned_by": "minimax"
                },
                {
                  "id": "MiniMax-M3",
                  "object": "model",
                  "created": 1780272000,
                  "owned_by": "minimax"
                }
              ]
            }
            """;

    @Mock
    AiProviderHttp http;

    @Test
    void describesTheMiniMaxProviderAndItsCapabilities() {
        var descriptor = provider().descriptor();

        assertThat(descriptor.provider()).isEqualTo("minimax");
        assertThat(descriptor.displayName()).isEqualTo("MiniMax");
        assertThat(descriptor.defaultBaseUrl()).isEqualTo("https://api.minimax.cn");
        assertThat(descriptor.defaultProtocol()).isEqualTo("messages");
        assertThat(descriptor.protocols())
                .containsExactly("messages", "chat-completions", "responses");
        assertThat(descriptor.modelTypes()).containsExactly("chat", "image", "video");
        assertThat(descriptor.capabilities())
                .extracting(capability -> capability.code() + ":" + capability.status())
                .containsExactly(
                        "chat:available",
                        "reasoning:available",
                        "tools:available",
                        "vision:available",
                        "web-search:available",
                        "files:available",
                        "image:available",
                        "video:available");
        assertThat(descriptor.requiresBaseUrl()).isFalse();
    }

    @Test
    void resolvesDocumentedEndpointsFromEveryBaseUrlForm() {
        var provider = provider();

        assertThat(provider.modelsUrl(null)).isEqualTo("https://api.minimax.cn/v1/models");
        assertThat(provider.anthropicModelsUrl(null))
                .isEqualTo("https://api.minimax.cn/anthropic/v1/models");
        assertThat(provider.modelsUrl("https://api.minimax.cn/"))
                .isEqualTo("https://api.minimax.cn/v1/models");
        assertThat(provider.modelsUrl("https://api.minimax.cn/v1"))
                .isEqualTo("https://api.minimax.cn/v1/models");
        assertThat(provider.modelsUrl("https://api.minimax.cn/anthropic"))
                .isEqualTo("https://api.minimax.cn/v1/models");
        assertThat(provider.modelsUrl("https://api.minimax.cn/anthropic/v1"))
                .isEqualTo("https://api.minimax.cn/v1/models");
        assertThat(provider.anthropicBaseUrl("https://api.minimax.cn"))
                .isEqualTo("https://api.minimax.cn/anthropic/v1");
        assertThat(provider.chatCompletionsBaseUrl("https://api.minimax.cn"))
                .isEqualTo("https://api.minimax.cn/v1");
        assertThat(provider.responsesBaseUrl("https://api.minimax.cn"))
                .isEqualTo("https://api.minimax.cn/v1");
        assertThat(provider.filesUploadUrl(null)).isEqualTo("https://api.minimax.cn/v1/files/upload");
        assertThat(provider.ttsUrl(null)).isEqualTo("https://api.minimax.cn/v1/t2a_v2");
        assertThat(provider.asrUrl(null)).isEqualTo("https://api.minimax.cn/v1/speech_to_text");
        assertThat(provider.speechAsyncUrl(null))
                .isEqualTo("https://api.minimax.cn/v1/t2a_async_v2");
        assertThat(provider.speechTaskUrl(null))
                .isEqualTo("https://api.minimax.cn/v1/query/t2a_async_query_v2");
        assertThat(provider.ttsWebSocketUrl(null, false))
                .isEqualTo("wss://api.minimax.cn/ws/v1/t2a_v2");
        assertThat(provider.ttsWebSocketUrl("http://localhost:8080", true))
                .isEqualTo("ws://localhost:8080/ws/v1/t2a_v2_bidi");
        assertThat(provider.responsesInputTokensUrl(null))
                .isEqualTo("https://api.minimax.cn/v1/responses/input_tokens");
        assertThat(provider.imageGenerationsUrl(null))
                .isEqualTo("https://api.minimax.cn/v1/images/generations");
        assertThat(provider.videoGenerationUrl(null))
                .isEqualTo("https://api.minimax.cn/v2/video_generation");
        assertThat(provider.musicGenerationUrl(null))
                .isEqualTo("https://api.minimax.cn/v1/music_generation");
        assertThat(provider.musicCoverUrl(null))
                .isEqualTo("https://api.minimax.cn/v1/music_cover_preprocess");
    }

    @Test
    void discoversProviderModelsAndSeparatesRetiredCatalogEntriesFromSelectableModels() {
        var provider = provider();
        when(http.getJson(any(), any(), any(Duration.class))).thenReturn(Mono.just(CATALOG));
        when(http.getJson(any(), any(), any(), any(Duration.class), any(AiProviderAuth.class)))
                .thenReturn(Mono.just("""
                        {
                          "data": [
                            {"id": "speech-2.8-hd", "display_name": "Speech 2.8 HD"},
                            {"id": "MiniMax-M3", "display_name": "Duplicate"}
                          ]
                        }
                        """));

        StepVerifier.create(provider.discover(channel(), Map.of("apiKey", "secret")))
                .assertNext(models -> {
                    assertThat(models).extracting(AiProviderModel::modelId)
                            .startsWith("MiniMax-M3.1-Flash", "MiniMax-M3")
                            .contains("speech-2.8-hd", "MiniMax-H3", "image-01", "asr-1.0");
                    assertThat(models.stream()
                                    .filter(model -> provider.acceptsModel(model.modelId()))
                                    .map(AiProviderModel::modelId))
                            .containsExactly(
                                    "MiniMax-M3.1-Flash",
                                    "MiniMax-M3",
                                    "MiniMax-H3",
                                    "MiniMax-H3-Highspeed",
                                    "MiniMax-H3-Lite",
                                    "MiniMax-H3-Max",
                                    "MiniMax-H3-Image",
                                    "MiniMax-H3-Image-Highspeed");
                    assertThat(models)
                            .filteredOn(model -> model.modelType().value().equals("audio"))
                            .allSatisfy(model -> assertThat(model.catalog())
                                    .containsEntry("enabled", false)
                                    .containsEntry("adaptationStatus", "RETIRED")
                                    .containsEntry("retired", true));
                    var first = models.getFirst();
                    assertThat(first.displayName()).isEqualTo("MiniMax M3.1 Flash");
                    assertThat(first.modelType().value()).isEqualTo("chat");
                    assertThat(first.catalog())
                            .containsEntry("provider", "minimax")
                            .containsEntry("model", "MiniMax-M3.1-Flash")
                            .containsEntry("source", "provider")
                            .containsEntry("created", 1789556118L)
                            .containsEntry("ownedBy", "minimax");
                    var speech = models.stream()
                            .filter(model -> model.modelId().equals("speech-2.8-hd"))
                            .findFirst()
                            .orElseThrow();
                    assertThat(speech.displayName()).isEqualTo("MiniMax Speech 2.8 HD");
                    assertThat(speech.modelType().value()).isEqualTo("audio");
                    assertThat(speech.catalog())
                            .containsEntry("enabled", false)
                            .containsEntry("adaptationStatus", "RETIRED")
                            .containsEntry("retired", true);
                    var catalogued = models.stream()
                            .filter(model -> model.modelId().equals("MiniMax-H3"))
                            .findFirst()
                            .orElseThrow();
                    assertThat(catalogued.modelType().value()).isEqualTo("video");
                    assertThat(catalogued.displayName()).isEqualTo("MiniMax H3");
                    assertThat(catalogued.features()).containsExactly("video-generation");
                    assertThat(catalogued.catalog())
                            .containsEntry("source", "provider-documented");
                    assertThat(models.stream()
                                    .filter(model -> model.modelId().equals("image-01"))
                                    .findFirst()
                                    .orElseThrow()
                                    .catalog())
                            .containsEntry("enabled", false)
                            .containsEntry("adaptationStatus", "RETIRED")
                            .containsEntry("retired", true);
                })
                .verifyComplete();

        verify(http).getJson(
                eq(URI.create("https://api.minimax.cn/v1/models")),
                eq(Map.of("apiKey", "secret")),
                eq(Duration.ofMillis(30_000)));
        verify(http).getJson(
                eq(URI.create("https://api.minimax.cn/anthropic/v1/models")),
                eq(Map.of("apiKey", "secret")),
                eq(Map.of()),
                eq(Duration.ofMillis(30_000)),
                eq(AiProviderAuth.X_API_KEY));
    }

    @Test
    void documentsOnlySupportedH3MediaModes() {
        var videos = MiniMaxCatalog.mediaModels().stream()
                .filter(model -> model.modelType() == AiModelType.VIDEO)
                .filter(model -> model.modelId().startsWith("MiniMax-H3"))
                .toList();
        var images = MiniMaxCatalog.mediaModels().stream()
                .filter(model -> model.modelType() == AiModelType.IMAGE)
                .filter(model -> model.modelId().startsWith("MiniMax-H3-Image"))
                .toList();

        assertThat(videos)
                .extracting(AiProviderModel::modelId)
                .containsExactly(
                        "MiniMax-H3",
                        "MiniMax-H3-Highspeed",
                        "MiniMax-H3-Lite",
                        "MiniMax-H3-Max");
        assertThat(videos).allSatisfy(model -> {
            assertThat(model.parameterSchema()).isNotEmpty();
            var schema = GenerationParameterSchema.of(
                    model.parameterSchema(), GenerationTask.MediaType.VIDEO);
            assertThat(schema.supportedModes())
                    .containsExactlyInAnyOrder(
                            GenerationTask.Operation.TEXT,
                            GenerationTask.Operation.REFERENCE,
                            GenerationTask.Operation.FRAME,
                            GenerationTask.Operation.EDIT,
                            GenerationTask.Operation.MOTION,
                            GenerationTask.Operation.CONTINUE);
        });

        assertThat(images)
                .extracting(AiProviderModel::modelId)
                .containsExactly("MiniMax-H3-Image", "MiniMax-H3-Image-Highspeed");
        assertThat(images).allSatisfy(model -> {
            assertThat(model.parameterSchema()).isNotEmpty();
            var schema = GenerationParameterSchema.of(
                    model.parameterSchema(), GenerationTask.MediaType.IMAGE);
            assertThat(schema.supportedModes())
                    .containsExactlyInAnyOrder(
                            GenerationTask.Operation.TEXT, GenerationTask.Operation.EDIT)
                    .doesNotContain(GenerationTask.Operation.REFERENCE);
        });
    }

    @Test
    void declaresPerVariantResolutionsAndDurations() {
        assertVideoCapability(
                "MiniMax-H3", "768P", List.of("768P", "2K"), "480P", 4, 15, 4);
        assertVideoCapability(
                "MiniMax-H3-Highspeed",
                "768P",
                List.of("480P", "768P"),
                "2K",
                4,
                15,
                4);
        assertVideoCapability(
                "MiniMax-H3-Lite",
                "768P",
                List.of("480P", "768P"),
                "2K",
                4,
                15,
                4);
        assertVideoCapability(
                "MiniMax-H3-Max",
                "768P",
                List.of("480P", "768P"),
                "2K",
                5,
                15,
                5);
    }

    @Test
    void declaresTheOfficialVideoReferenceLimit() {
        var schema = videoSchema("MiniMax-H3");

        assertThat(MiniMaxProvider.MAX_VIDEO_REFERENCE_IMAGES).isEqualTo(9);
        assertThat(MiniMaxProvider.MAX_VIDEO_REFERENCE_VIDEOS).isEqualTo(3);
        assertThat(MiniMaxProvider.MAX_VIDEO_REFERENCE_AUDIOS).isEqualTo(3);
        schema.validate(
                GenerationTask.Operation.REFERENCE, schema.normalize(Map.of()), assetIds(9));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.REFERENCE, schema.normalize(Map.of()), assetIds(10)))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode()).isEqualTo("generation-reference-count-invalid");
                    assertThat(error.getMessage()).contains("1 到 9");
                });
    }

    @Test
    void declaresAdaptiveRatiosAndAudioDefaultsPerVideoModel() {
        var h3 = videoSchema("MiniMax-H3");
        assertThat(h3.normalize(Map.of()))
                .containsEntry("ratio", "adaptive")
                .containsEntry("audio", true);

        var lite = videoSchema("MiniMax-H3-Lite");
        assertThat(lite.normalize(Map.of()))
                .containsEntry("ratio", "16:9")
                .containsEntry("audio", true);
        assertThatThrownBy(() -> lite.validate(
                        GenerationTask.Operation.TEXT,
                        lite.normalize(Map.of("ratio", "adaptive")),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-ratio-invalid"));
    }

    @Test
    void declaresTheOfficialImageQuantityAndReferenceLimits() {
        var schema = imageSchema("MiniMax-H3-Image");

        assertThat(schema.normalize(Map.of()))
                .containsEntry("resolution", "4K")
                .containsEntry("ratio", "auto")
                .containsEntry("quantity", 1);
        schema.validate(
                GenerationTask.Operation.TEXT,
                schema.normalize(Map.of("quantity", 10)),
                List.of());
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("quantity", 11)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode()).isEqualTo("generation-quantity-invalid");
                    assertThat(error.getMessage()).contains("1 到 10");
                });

        schema.validate(
                GenerationTask.Operation.EDIT,
                schema.normalize(Map.of()),
                assetIds(16));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.EDIT,
                        schema.normalize(Map.of()),
                        assetIds(17)))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getCode()).isEqualTo("generation-reference-count-invalid");
                    assertThat(error.getMessage()).contains("1 到 16");
                });
    }

    @Test
    void retiresEveryMediaModelOutsideTheSupportedH3Catalog() {
        var excluded = MiniMaxCatalog.mediaModels().stream()
                .filter(model -> !model.modelId().startsWith("MiniMax-H3"))
                .toList();

        assertThat(excluded).hasSize(14);
        assertThat(excluded).allSatisfy(model -> assertThat(model.catalog())
                .containsEntry("enabled", false)
                .containsEntry("adaptationStatus", "RETIRED")
                .containsEntry("retired", true));
        assertThat(MiniMaxCatalog.mediaModels())
                .filteredOn(model -> model.modelId().startsWith("MiniMax-H3"))
                .allSatisfy(model -> assertThat(model.catalog())
                        .doesNotContainEntry("enabled", false)
                        .doesNotContainEntry("retired", true));
    }

    @Test
    void keepsExcludedModelsDisabledWhenProviderMetadataClaimsTheyAreEnabled() {
        var excludedIds = List.of(
                "minimax-hailuo-2.3",
                "speech-2.8-hd",
                "asr-1.0",
                "minimax-h2",
                "minimax-m2.7",
                "image-01");

        for (var modelId : excludedIds) {
            var enriched = MiniMaxCatalog.enrich(providerModel(modelId, typeOf(modelId)));
            assertThat(enriched.catalog())
                    .containsEntry("enabled", false)
                    .containsEntry("adaptationStatus", "RETIRED")
                    .containsEntry("retired", true);
            assertThat(enriched.parameterSchema()).isEmpty();
        }

        var active = MiniMaxCatalog.enrich(
                providerModel("minimax-h3", AiModelType.VIDEO));
        assertThat(active.displayName()).isEqualTo("MiniMax H3");
        assertThat(active.catalog())
                .containsEntry("enabled", true)
                .containsEntry("retired", false);
        assertThat(active.parameterSchema()).isNotEmpty();
        assertThat(GenerationParameterSchema.of(
                                active.parameterSchema(), GenerationTask.MediaType.VIDEO)
                        .supportedModes())
                .containsExactlyInAnyOrder(
                        GenerationTask.Operation.TEXT,
                        GenerationTask.Operation.REFERENCE,
                        GenerationTask.Operation.FRAME,
                        GenerationTask.Operation.EDIT,
                        GenerationTask.Operation.MOTION,
                        GenerationTask.Operation.CONTINUE);
    }

    @Test
    void retiresUndeclaredH3VariantsReturnedByProviderDiscovery() {
        var variants = Map.of(
                "MiniMax-H3-Experimental", AiModelType.VIDEO,
                "MiniMax-H3-Image-Experimental", AiModelType.IMAGE);

        for (var variant : variants.entrySet()) {
            var enriched = MiniMaxCatalog.enrich(
                    providerModel(variant.getKey(), variant.getValue()));
            assertThat(enriched.catalog())
                    .containsEntry("enabled", false)
                    .containsEntry("adaptationStatus", "RETIRED")
                    .containsEntry("retired", true)
                    .containsEntry("excludedReason", "模型未在统一能力矩阵中声明。");
        }
    }

    @Test
    void restoresCanonicalDisplayNameForLowercaseProviderIds() {
        var provider = provider();
        when(http.getJson(any(), any(), any(Duration.class))).thenReturn(Mono.just("""
                {"data":[{"id":"minimax-m2.1-highspeed","owned_by":"minimax"}]}
                """));
        when(http.getJson(any(), any(), any(), any(Duration.class), any(AiProviderAuth.class)))
                .thenReturn(Mono.just("{\"data\":[]}"));

        StepVerifier.create(provider.discover(channel(), Map.of("apiKey", "secret")))
                .assertNext(models -> {
                    var model = models.stream()
                            .filter(item -> item.modelId().equals("minimax-m2.1-highspeed"))
                            .findFirst()
                            .orElseThrow();
                    assertThat(model.displayName()).isEqualTo("MiniMax M2.1 高速版");
                    assertThat(model.modelType().value()).isEqualTo("chat");
                })
                .verifyComplete();
    }

    @Test
    void infersTypesForMediaModelsReturnedByTheProvider() {
        var provider = provider();
        when(http.getJson(any(), any(), any(Duration.class))).thenReturn(Mono.just("""
                {
                  "data": [
                    {"id": "MiniMax-H3", "owned_by": "minimax"},
                    {"id": "speech-2.8-hd", "owned_by": "minimax"},
                    {"id": "MiniMax-H3-Image", "owned_by": "minimax"}
                  ]
                }
                """));
        when(http.getJson(any(), any(), any(), any(Duration.class), any(AiProviderAuth.class)))
                .thenReturn(Mono.just("{\"data\":[]}"));

        StepVerifier.create(provider.discover(channel(), Map.of("apiKey", "secret")))
                .assertNext(models -> {
                    assertThat(models)
                            .filteredOn(model -> model.source().equals("provider"))
                            .extracting(model -> model.modelId() + ":" + model.modelType().value())
                            .containsExactly(
                                    "MiniMax-H3:video",
                                    "speech-2.8-hd:audio",
                                    "MiniMax-H3-Image:image");
                })
                .verifyComplete();
    }

    @Test
    void rejectsCatalogPayloadsWithoutADataArray() {
        var provider = provider();
        when(http.getJson(any(), any(), any(Duration.class))).thenReturn(Mono.just("{}"));
        when(http.getJson(any(), any(), any(), any(Duration.class), any(AiProviderAuth.class)))
                .thenReturn(Mono.just("{\"data\":[]}"));

        StepVerifier.create(provider.discover(channel(), Map.of("apiKey", "secret")))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("ai-provider-discovery-invalid-response");
                })
                .verify();
    }

    @Test
    void exposesProfilesForTheDocumentedProtocols() {
        var provider = provider();

        assertThat(provider.protocolProfile(AiProtocol.CHAT_COMPLETIONS))
                .isInstanceOf(MiniMaxChatCompletionsProfile.class);
        assertThat(provider.protocolProfile(AiProtocol.MESSAGES))
                .isInstanceOf(MiniMaxMessagesProfile.class);
        assertThat(provider.protocolProfile(AiProtocol.RESPONSES))
                .isInstanceOf(MiniMaxResponsesProfile.class);
        assertThat(provider.protocolProfile(AiProtocol.SYSTEM_ONE)).isNull();
    }

    @Test
    void acceptsOnlyMiniMaxModelIdentifiers() {
        var provider = provider();

        assertThat(provider.acceptsModel("MiniMax-M3.1-Flash")).isTrue();
        assertThat(provider.acceptsModel(" minimax-m3 ")).isTrue();
        assertThat(provider.acceptsModel("MiniMax-H3")).isTrue();
        assertThat(provider.acceptsModel("MiniMax-H3-Image")).isTrue();
        assertThat(provider.acceptsModel("MiniMax-H3-Max")).isTrue();
        assertThat(provider.acceptsModel("speech-2.8-hd")).isFalse();
        assertThat(provider.acceptsModel("asr-1.0")).isFalse();
        assertThat(provider.acceptsModel("T2V-01")).isFalse();
        assertThat(provider.acceptsModel("image-01")).isFalse();
        assertThat(provider.acceptsModel("MiniMax-Hailuo-02")).isFalse();
        assertThat(provider.acceptsModel("gpt-5")).isFalse();
        assertThat(provider.acceptsModel(null)).isFalse();
    }

    @Test
    void mapsThinkingTogglesAndEffortForEveryProtocol() {
        var chat = new MiniMaxChatCompletionsProfile();

        assertThat(chat.reasoningBodyParams(false, "high")).isEmpty();
        assertThat(chat.reasoningBodyParams(true, null)).isEmpty();
        assertThat(chat.reasoningBodyParams(true, "none"))
                .isEqualTo(Map.of("thinking", Map.of("type", "disabled")));
        assertThat(chat.reasoningBodyParams(true, "minimal"))
                .isEqualTo(Map.of(
                        "thinking", Map.of("type", "adaptive"),
                        "reasoning_effort", "low"));
        assertThat(chat.reasoningBodyParams(true, "xhigh"))
                .isEqualTo(Map.of(
                        "thinking", Map.of("type", "adaptive"),
                        "reasoning_effort", "xhigh"));

        var messages = new MiniMaxMessagesProfile();
        assertThat(messages.reasoningBodyParams(true, "medium"))
                .isEqualTo(Map.of(
                        "thinking", Map.of("type", "adaptive"),
                        "output_config", Map.of("effort", "medium")));

        var responses = new MiniMaxResponsesProfile();
        assertThat(responses.reasoningEffort(true, "none")).isNull();
        assertThat(responses.reasoningEffort(true, "minimal")).isEqualTo("minimal");
        assertThat(responses.reasoningEffort(true, "ultra")).isEqualTo("max");
    }

    private MiniMaxProvider provider() {
        return new MiniMaxProvider(http);
    }

    private static AiProviderModel providerModel(String modelId, AiModelType modelType) {
        return new AiProviderModel(
                modelId,
                modelId,
                modelType,
                "provider",
                null,
                null,
                List.of(),
                List.of(),
                List.of(),
                Map.of(),
                Map.of(
                        "enabled", true,
                        "adaptationStatus", "AVAILABLE",
                        "retired", false));
    }

    private static void assertVideoCapability(
            String modelId,
            String defaultResolution,
            List<String> supportedResolutions,
            String rejectedResolution,
            int minDuration,
            int maxDuration,
            int defaultDuration) {
        var schema = videoSchema(modelId);
        assertThat(schema.normalize(Map.of()))
                .containsEntry("resolution", defaultResolution)
                .containsEntry("duration", defaultDuration);
        for (var supportedResolution : supportedResolutions) {
            schema.validate(
                    GenerationTask.Operation.TEXT,
                    schema.normalize(Map.of(
                            "resolution", supportedResolution, "duration", maxDuration)),
                    List.of());
        }
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("resolution", rejectedResolution)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-resolution-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("duration", maxDuration + 1)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-duration-invalid"));
        assertThatThrownBy(() -> schema.validate(
                        GenerationTask.Operation.TEXT,
                        schema.normalize(Map.of("duration", minDuration - 1)),
                        List.of()))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.getCode())
                        .isEqualTo("generation-duration-invalid"));
    }

    private static GenerationParameterSchema videoSchema(String modelId) {
        var model = MiniMaxCatalog.mediaModels().stream()
                .filter(item -> item.modelId().equals(modelId))
                .findFirst()
                .orElseThrow();
        return GenerationParameterSchema.of(
                model.parameterSchema(), GenerationTask.MediaType.VIDEO);
    }

    private static GenerationParameterSchema imageSchema(String modelId) {
        var model = MiniMaxCatalog.mediaModels().stream()
                .filter(item -> item.modelId().equals(modelId))
                .findFirst()
                .orElseThrow();
        return GenerationParameterSchema.of(
                model.parameterSchema(), GenerationTask.MediaType.IMAGE);
    }

    private static List<String> assetIds(int count) {
        var ids = new ArrayList<String>();
        for (var index = 0; index < count; index++) {
            ids.add("asset-" + index);
        }
        return List.copyOf(ids);
    }

    private static AiModelType typeOf(String modelId) {
        if (modelId.contains("image")) {
            return AiModelType.IMAGE;
        }
        if (modelId.contains("hailuo")) {
            return AiModelType.VIDEO;
        }
        if (modelId.startsWith("minimax-h2")) {
            return AiModelType.VIDEO;
        }
        if (modelId.startsWith("speech-") || modelId.startsWith("asr-")) {
            return AiModelType.AUDIO;
        }
        return AiModelType.CHAT;
    }

    private static AiChannelEntity channel() {
        var channel = new AiChannelEntity();
        channel.setProvider("minimax");
        channel.setProtocol("messages");
        channel.setBaseUrl("https://api.minimax.cn");
        channel.setTimeoutMs(30_000);
        return channel;
    }
}
