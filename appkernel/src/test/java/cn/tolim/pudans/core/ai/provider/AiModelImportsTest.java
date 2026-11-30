package cn.tolim.pudans.core.ai.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.AiChannelModel;
import cn.tolim.pudans.contract.ai.AiModel;
import cn.tolim.pudans.contract.ai.dto.AiChannelModelCreateRequest;
import cn.tolim.pudans.contract.ai.dto.AiChannelModelUpdateRequest;
import cn.tolim.pudans.contract.ai.dto.AiDiscoveredModel;
import cn.tolim.pudans.contract.ai.dto.AiModelCreateRequest;
import cn.tolim.pudans.contract.ai.dto.AiModelDiscovery;
import cn.tolim.pudans.contract.ai.dto.AiModelImportRequest;
import cn.tolim.pudans.contract.ai.dto.AiModelUpdateRequest;
import cn.tolim.pudans.core.ai.AiChannelModels;
import cn.tolim.pudans.core.ai.AiModels;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelModelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiModelRepository;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.reactive.TransactionalOperator;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class AiModelImportsTest {

    @Mock
    AiModelDiscoveries discoveries;

    @Mock
    AiModels models;

    @Mock
    AiChannelModels channelModels;

    @Mock
    AiModelRepository modelRepository;

    @Mock
    AiChannelModelRepository channelModelRepository;

    @Mock
    TransactionalOperator transactions;

    @Test
    void importsASelectedModelAndBindsTheChannelRoute() {
        var channelId = UUID.randomUUID();
        var saved = model(channelId);
        var route = route(channelId, saved);
        when(discoveries.discover("workspace-a", channelId)).thenReturn(Mono.just(discovery(channelId)));
        when(modelRepository.findAll()).thenReturn(Flux.empty());
        when(channelModelRepository.findByChannelId(channelId)).thenReturn(Flux.empty());
        when(models.create(any(AiModelCreateRequest.class))).thenReturn(Mono.just(saved));
        when(channelModels.create(any(AiChannelModelCreateRequest.class))).thenReturn(Mono.just(route));
        doAnswer(invocation -> invocation.getArgument(0))
                .when(transactions)
                .transactional(org.mockito.ArgumentMatchers.<Mono<Object>>any());

        var imports = new AiModelImports(
                discoveries, models, channelModels, modelRepository, channelModelRepository, transactions);

        StepVerifier.create(imports.importModels(
                        "workspace-a",
                        channelId,
                        new AiModelImportRequest(List.of("custom-model"))))
                .assertNext(result -> {
                    assertThat(result.created()).isEqualTo(1);
                    assertThat(result.updated()).isZero();
                    assertThat(result.skipped()).isZero();
                })
                .verifyComplete();

        var request = ArgumentCaptor.forClass(AiModelCreateRequest.class);
        verify(models).create(request.capture());
        assertThat(request.getValue().logicalName()).isEqualTo("custom/custom-model");
        assertThat(request.getValue().contextWindow()).isEqualTo(1_048_576);
        assertThat(request.getValue().capabilities()).containsKey("chat");
        assertThat(details(request.getValue().capabilities(), "chat"))
                .containsEntry(
                        "features",
                        List.of("streaming", "tools", "reasoning", "structured_output"))
                .containsEntry(
                        "modalities",
                        Map.of("input", List.of("text"), "output", List.of("text")));
        verify(channelModels).create(any(AiChannelModelCreateRequest.class));
    }

    @Test
    void skipsModelsOutsideTheRequestedSelection() {
        var channelId = UUID.randomUUID();
        when(discoveries.discover("workspace-a", channelId)).thenReturn(Mono.just(discovery(channelId)));
        when(modelRepository.findAll()).thenReturn(Flux.empty());
        when(channelModelRepository.findByChannelId(channelId)).thenReturn(Flux.empty());
        doAnswer(invocation -> invocation.getArgument(0))
                .when(transactions)
                .transactional(org.mockito.ArgumentMatchers.<Mono<Object>>any());

        var imports = new AiModelImports(
                discoveries, models, channelModels, modelRepository, channelModelRepository, transactions);

        StepVerifier.create(imports.importModels(
                        "workspace-a",
                        channelId,
                        new AiModelImportRequest(List.of("unknown-model"))))
                .assertNext(result -> {
                    assertThat(result.created()).isZero();
                    assertThat(result.skipped()).isEqualTo(2);
                })
                .verifyComplete();
    }

    @Test
    void importsUnavailableModelAsDisabledAndLeavesItsNewRouteDisabled() {
        var channelId = UUID.randomUUID();
        var saved = model(channelId, "disabled");
        var route = route(channelId, saved);
        when(discoveries.discover("workspace-a", channelId))
                .thenReturn(Mono.just(discovery(channelId, "unavailable")));
        when(modelRepository.findAll()).thenReturn(Flux.empty());
        when(channelModelRepository.findByChannelId(channelId)).thenReturn(Flux.empty());
        when(models.create(any(AiModelCreateRequest.class))).thenReturn(Mono.just(saved));
        when(channelModels.create(any(AiChannelModelCreateRequest.class))).thenReturn(Mono.just(route));
        doAnswer(invocation -> invocation.getArgument(0))
                .when(transactions)
                .transactional(org.mockito.ArgumentMatchers.<Mono<Object>>any());

        var imports = new AiModelImports(
                discoveries, models, channelModels, modelRepository, channelModelRepository, transactions);

        StepVerifier.create(imports.importModels(
                        "workspace-a",
                        channelId,
                        new AiModelImportRequest(List.of("custom-model"))))
                .assertNext(result -> assertThat(result.created()).isEqualTo(1))
                .verifyComplete();

        var modelRequest = ArgumentCaptor.forClass(AiModelCreateRequest.class);
        verify(models).create(modelRequest.capture());
        assertThat(modelRequest.getValue().status()).isEqualTo("disabled");

        var routeRequest = ArgumentCaptor.forClass(AiChannelModelCreateRequest.class);
        verify(channelModels).create(routeRequest.capture());
        assertThat(routeRequest.getValue().enabled()).isFalse();
    }

    @ParameterizedTest
    @CsvSource({"deepseek-v4-pro, placeholder", "MiniMax-Hailuo-2.3, retired"})
    void importsUnadaptedModelsAsDisabledAndLeavesTheirNewRouteDisabled(
            String modelKey, String catalogStatus) {
        var channelId = UUID.randomUUID();
        var saved = model(channelId, "disabled");
        var route = route(channelId, saved);
        when(discoveries.discover("workspace-a", channelId))
                .thenReturn(Mono.just(discovery(channelId, modelKey, catalogStatus)));
        when(modelRepository.findAll()).thenReturn(Flux.empty());
        when(channelModelRepository.findByChannelId(channelId)).thenReturn(Flux.empty());
        when(models.create(any(AiModelCreateRequest.class))).thenReturn(Mono.just(saved));
        when(channelModels.create(any(AiChannelModelCreateRequest.class))).thenReturn(Mono.just(route));
        doAnswer(invocation -> invocation.getArgument(0))
                .when(transactions)
                .transactional(org.mockito.ArgumentMatchers.<Mono<Object>>any());

        var imports = new AiModelImports(
                discoveries, models, channelModels, modelRepository, channelModelRepository, transactions);

        StepVerifier.create(imports.importModels(
                        "workspace-a",
                        channelId,
                        new AiModelImportRequest(List.of(modelKey))))
                .assertNext(result -> assertThat(result.created()).isEqualTo(1))
                .verifyComplete();

        var modelRequest = ArgumentCaptor.forClass(AiModelCreateRequest.class);
        verify(models).create(modelRequest.capture());
        assertThat(modelRequest.getValue().status()).isEqualTo("disabled");

        var routeRequest = ArgumentCaptor.forClass(AiChannelModelCreateRequest.class);
        verify(channelModels).create(routeRequest.capture());
        assertThat(routeRequest.getValue().enabled()).isFalse();
    }

    @Test
    void disablesAnExistingRouteWhenTheImportedModelBecomesUnavailable() {
        var channelId = UUID.randomUUID();
        var existingModel = model(channelId);
        var existingRoute = route(channelId, existingModel);
        var saved = modelWithId(existingModel.id(), "disabled");
        when(discoveries.discover("workspace-a", channelId))
                .thenReturn(Mono.just(discovery(channelId, "custom-model", "placeholder")));
        when(modelRepository.findAll()).thenReturn(Flux.just(existingModel));
        when(channelModelRepository.findByChannelId(channelId)).thenReturn(Flux.just(existingRoute));
        when(models.update(eq(existingModel.id()), any(AiModelUpdateRequest.class)))
                .thenReturn(Mono.just(saved));
        when(channelModels.update(eq(existingRoute.id()), any(AiChannelModelUpdateRequest.class)))
                .thenReturn(Mono.just(existingRoute));
        doAnswer(invocation -> invocation.getArgument(0))
                .when(transactions)
                .transactional(org.mockito.ArgumentMatchers.<Mono<Object>>any());

        var imports = new AiModelImports(
                discoveries, models, channelModels, modelRepository, channelModelRepository, transactions);

        StepVerifier.create(imports.importModels(
                        "workspace-a",
                        channelId,
                        new AiModelImportRequest(List.of("custom-model"))))
                .assertNext(result -> assertThat(result.updated()).isEqualTo(1))
                .verifyComplete();

        var routeRequest = ArgumentCaptor.forClass(AiChannelModelUpdateRequest.class);
        verify(channelModels).update(eq(existingRoute.id()), routeRequest.capture());
        assertThat(routeRequest.getValue().enabled()).isFalse();
    }

    @Test
    void keepsAnExistingDisabledRouteDisabledWhenTheModelIsImportedAgain() {
        var channelId = UUID.randomUUID();
        var existingModel = modelWithId(UUID.randomUUID(), "disabled");
        var existingRoute = route(channelId, existingModel, false);
        when(discoveries.discover("workspace-a", channelId)).thenReturn(Mono.just(discovery(channelId)));
        when(modelRepository.findAll()).thenReturn(Flux.just(existingModel));
        when(channelModelRepository.findByChannelId(channelId)).thenReturn(Flux.just(existingRoute));
        when(models.update(eq(existingModel.id()), any(AiModelUpdateRequest.class)))
                .thenReturn(Mono.just(existingModel));
        when(channelModels.update(eq(existingRoute.id()), any(AiChannelModelUpdateRequest.class)))
                .thenReturn(Mono.just(existingRoute));
        doAnswer(invocation -> invocation.getArgument(0))
                .when(transactions)
                .transactional(org.mockito.ArgumentMatchers.<Mono<Object>>any());

        var imports = new AiModelImports(
                discoveries, models, channelModels, modelRepository, channelModelRepository, transactions);

        StepVerifier.create(imports.importModels(
                        "workspace-a",
                        channelId,
                        new AiModelImportRequest(List.of("custom-model"))))
                .assertNext(result -> assertThat(result.updated()).isEqualTo(1))
                .verifyComplete();

        var modelRequest = ArgumentCaptor.forClass(AiModelUpdateRequest.class);
        verify(models).update(eq(existingModel.id()), modelRequest.capture());
        assertThat(modelRequest.getValue().status()).isEqualTo("disabled");

        var routeRequest = ArgumentCaptor.forClass(AiChannelModelUpdateRequest.class);
        verify(channelModels).update(eq(existingRoute.id()), routeRequest.capture());
        assertThat(routeRequest.getValue().enabled()).isFalse();
    }

    private static AiModelDiscovery discovery(UUID channelId) {
        return discovery(channelId, null);
    }

    private static AiModelDiscovery discovery(UUID channelId, String catalogStatus) {
        return discovery(channelId, "custom-model", catalogStatus);
    }

    private static AiModelDiscovery discovery(
            UUID channelId, String modelKey, String catalogStatus) {
        var model = new AiDiscoveredModel(
                modelKey,
                "Custom Model",
                "Custom snapshot",
                "chat",
                "chat-completions",
                List.of("chat-completions", "messages", "responses"),
                1_048_576,
                393_216,
                List.of("chat"),
                List.of("streaming", "tools", "reasoning", "structured_output"),
                Map.of("input", List.of("text"), "output", List.of("text")),
                Map.of("protocol", "chat-completions"),
                Map.of("provider", "custom", "model", modelKey),
                "provider",
                catalogStatus,
                null);
        return new AiModelDiscovery(
                channelId,
                "workspace-a",
                "custom",
                "Custom",
                "chat-completions",
                "https://api.custom.com/v1",
                "custom",
                Instant.parse("2026-11-25T00:00:00Z"),
                Instant.parse("2026-11-25T00:00:00Z"),
                List.of(model));
    }

    private static AiModel model(UUID channelId) {
        return model(channelId, "active");
    }

    private static AiModel model(UUID channelId, String status) {
        return modelWithId(UUID.randomUUID(), status);
    }

    private static AiModel modelWithId(UUID id, String status) {
        return new AiModel(
                id,
                "custom/custom-model",
                "Custom Model",
                null,
                Map.of("chat", Map.of("type", "chat")),
                1_048_576,
                393_216,
                Map.of("protocol", "chat-completions"),
                status,
                Instant.now(),
                Instant.now());
    }

    private static AiChannelModel route(UUID channelId, AiModel model) {
        return route(channelId, model, true);
    }

    private static AiChannelModel route(UUID channelId, AiModel model, boolean enabled) {
        return new AiChannelModel(
                UUID.randomUUID(),
                channelId,
                model.id(),
                "custom-model",
                100,
                100,
                enabled,
                Map.of(),
                Map.of("upstreamModelKey", "custom-model"),
                Instant.now(),
                Instant.now());
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> details(Map<String, Object> capabilities, String key) {
        return (Map<String, Object>) capabilities.get(key);
    }
}
