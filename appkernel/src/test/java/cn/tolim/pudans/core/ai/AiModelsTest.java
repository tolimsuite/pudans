package cn.tolim.pudans.core.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.AiModel;
import cn.tolim.pudans.contract.ai.dto.AiModelCreateRequest;
import cn.tolim.pudans.contract.ai.dto.AiModelUpdateRequest;
import cn.tolim.pudans.core.ai.catalog.AiCapabilityRegistry;
import cn.tolim.pudans.core.ai.catalog.AiCatalogs;
import cn.tolim.pudans.contract.creation.GenerationTask;
import cn.tolim.pudans.core.ai.catalog.AiCapabilities;
import cn.tolim.pudans.core.ai.provider.AiProviders;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelModelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiDefaultModelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiModelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiPriceRuleRepository;
import cn.tolim.pudans.infra.r2dbc.ai.catalog.CatalogEntryRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class AiModelsTest {

    private static final Instant NOW = Instant.parse("2026-11-28T00:00:00Z");

    @Mock
    AiModelRepository models;

    @Mock
    AiChannelModelRepository channelModels;

    @Mock
    AiDefaultModelRepository defaultModels;

    @Mock
    AiPriceRuleRepository priceRules;

    @Mock
    CatalogEntryRepository catalogEntries;

    @Mock
    ObjectProvider<AiCapabilityRegistry> registryProvider;

    @Mock
    AiCapabilities capabilities;

    @Mock
    AiProviders providers;

    @Test
    void rejectsAnInvalidParameterSchemaBeforeInserting() {
        var service = service();
        var request = createRequest(Map.of(
                "mediaTypes",
                Map.of("video", Map.of(
                        "supportedModes", List.of("teleport")))));

        StepVerifier.create(service.create(request))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("ai-model-supported-modes-invalid");
                })
                .verify();

        verifyNoInteractions(models);
    }

    @Test
    void rejectsAnInvalidParameterSchemaBeforeUpdating() {
        var service = service();
        var existing = existingModel(Map.of());
        when(models.findById(existing.id())).thenReturn(Mono.just(existing));
        var request = new AiModelUpdateRequest(
                null,
                null,
                null,
                null,
                null,
                null,
                Map.of("mediaTypes", Map.of("video", Map.of(
                        "parameters", Map.of(
                                "duration", Map.of("type", "integer", "min", 8, "max", 4))))),
                null);

        StepVerifier.create(service.update(existing.id(), request))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("ai-model-parameter-definition-invalid");
                })
                .verify();

        verify(models, never()).update(any(AiModel.class));
    }

    @Test
    void persistsAValidParameterSchemaSoTheCatalogReadsItImmediately() {
        var service = service();
        var existing = existingModel(Map.of());
        var schema = Map.<String, Object>of(
                "mediaTypes",
                Map.of("video", Map.of(
                        "supportedModes", List.of("text"),
                        "defaults", Map.of("duration", 4),
                        "parameters", Map.of(
                                "resolution", Map.of(
                                        "type", "enum",
                                        "enum", List.of("480P", "720P"),
                                        "default", "480P"),
                                "duration", Map.of(
                                        "type", "integer",
                                        "min", 4,
                                        "max", 8,
                                        "default", 4)))));
        when(models.findById(existing.id())).thenReturn(Mono.just(existing));
        when(models.update(any(AiModel.class)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0)));
        var request = new AiModelUpdateRequest(
                null, null, null, null, null, null, schema, null);

        StepVerifier.create(service.update(existing.id(), request))
                .assertNext(saved -> assertThat(saved.parameterSchema()).isEqualTo(schema))
                .verifyComplete();

        var captor = ArgumentCaptor.forClass(AiModel.class);
        verify(models).update(captor.capture());
        assertThat(captor.getValue().parameterSchema()).isEqualTo(schema);
        assertThat(captor.getValue().updatedAt()).isEqualTo(NOW);
    }

    @Test
    void createsAModelWithAnEmptyParameterSchema() {
        var service = service();
        when(models.insert(any(AiModel.class)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0)));

        StepVerifier.create(service.create(createRequest(Map.of())))
                .assertNext(saved -> assertThat(saved.parameterSchema()).isEmpty())
                .verifyComplete();
    }

    @Test
    void patchedSchemaImmediatelyChangesTheModelCreationModes() {
        var service = service();
        var existing = existingModel(videoSchema("text"));
        var stored = new AtomicReference<>(existing);
        when(models.findById(existing.id())).thenReturn(Mono.just(existing));
        when(models.update(any(AiModel.class))).thenAnswer(invocation -> {
            AiModel saved = invocation.getArgument(0);
            stored.set(saved);
            return Mono.just(saved);
        });
        when(models.findAvailable()).thenAnswer(invocation -> Flux.defer(() -> Flux.just(stored.get())));
        when(catalogEntries.findActiveByKind(any(), any())).thenReturn(Flux.empty());
        lenient().when(capabilities.disabledKeys()).thenReturn(Mono.just(java.util.Set.of()));
        lenient().when(providers.documentedModels()).thenReturn(List.of());
        var catalogs = new AiCatalogs(
                catalogEntries, models, priceRules, defaultModels, registryProvider, capabilities, providers);

        assertThat(creationModelIds(catalogs, GenerationTask.Operation.TEXT))
                .containsExactly(existing.id());
        assertThat(creationModelIds(catalogs, GenerationTask.Operation.FRAME)).isEmpty();

        var request = new AiModelUpdateRequest(
                null, null, null, null, null, null, videoSchema("frame"), null);
        service.update(existing.id(), request).block();

        assertThat(creationModelIds(catalogs, GenerationTask.Operation.TEXT)).isEmpty();
        assertThat(creationModelIds(catalogs, GenerationTask.Operation.FRAME))
                .containsExactly(existing.id());
    }

    private static List<UUID> creationModelIds(
            AiCatalogs catalogs, GenerationTask.Operation mode) {
        var catalog = catalogs.creation(mode).block();
        assertThat(catalog).isNotNull();
        return catalog.mediaModes().stream()
                .flatMap(media -> media.models().stream())
                .map(model -> model.id())
                .toList();
    }

    private static Map<String, Object> videoSchema(String mode) {
        return Map.of(
                "mediaTypes",
                Map.of("video", Map.of(
                        "supportedModes", List.of(mode),
                        "defaults", Map.of("resolution", "480P", "duration", 4),
                        "parameters", Map.of(
                                "resolution", Map.of(
                                        "type", "enum",
                                        "enum", List.of("480P", "720P")),
                                "duration", Map.of(
                                        "type", "integer",
                                        "min", 4,
                                        "max", 8)))));
    }

    private AiModels service() {
        var service = new AiModels(models, channelModels, defaultModels, priceRules);
        service.setClock(Clock.fixed(NOW, ZoneOffset.UTC));
        return service;
    }

    private static AiModelCreateRequest createRequest(Map<String, Object> schema) {
        return new AiModelCreateRequest(
                "dashscope/custom",
                "自定义模型",
                null,
                Map.of("video", true),
                null,
                null,
                schema,
                "active");
    }

    private static AiModel existingModel(Map<String, Object> schema) {
        return new AiModel(
                UUID.randomUUID(),
                "dashscope/custom",
                "自定义模型",
                null,
                Map.of("video", true),
                null,
                null,
                schema,
                "active",
                NOW.minusSeconds(60),
                NOW.minusSeconds(60));
    }
}
