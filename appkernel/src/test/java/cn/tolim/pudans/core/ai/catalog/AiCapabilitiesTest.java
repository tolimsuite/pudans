package cn.tolim.pudans.core.ai.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.AiCapabilityState;
import cn.tolim.pudans.contract.ai.dto.AiCapabilityStatusRequest;
import cn.tolim.pudans.contract.ai.dto.AiToolDescriptor;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.ai.AiModelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiModelRepository.AvailableModel;
import cn.tolim.pudans.infra.r2dbc.ai.catalog.AiCapabilityStateRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class AiCapabilitiesTest {

    private static final Instant NOW = Instant.parse("2026-11-25T02:00:00Z");

    @Mock
    AiModelRepository models;

    @Mock
    AiCapabilityStateRepository states;

    @Mock
    ObjectProvider<AiCapabilityRegistry> registryProvider;

    private AiCapabilities capabilities;

    @BeforeEach
    void setUp() {
        capabilities = new AiCapabilities(models, states, registryProvider, new AiOfficialModelDirectory());
        capabilities.setClock(Clock.fixed(NOW, ZoneOffset.UTC));
        lenient().when(models.findAvailableByCapability(any())).thenReturn(Flux.empty());
        lenient().when(states.findAll()).thenReturn(Flux.empty());
        lenient().when(states.findByKey(any())).thenReturn(Mono.empty());
        lenient().when(registryProvider.getIfAvailable()).thenReturn(null);
    }

    @Test
    void listsOnlyOfficialModelsWithCountsAndPersistedState() {
        when(models.findAvailableByCapability("chat"))
                .thenReturn(Flux.just(available("minimax/MiniMax-M3.1-Flash", "minimax", "MiniMax-M3.1-Flash", "chat")));
        when(models.findAvailableByCapability("video"))
                .thenReturn(Flux.just(
                        available("minimax/MiniMax-H3", "minimax", "MiniMax-H3", "video"),
                        available("dashscope/wan3.0-video", "dashscope", "wan3.0-video", "video")));
        when(states.findAll())
                .thenReturn(Flux.just(new AiCapabilityState("video", false, NOW.plusSeconds(30))));
        var registry = new AiCapabilityRegistry() {
            @Override
            public Flux<AiToolDescriptor> tools() {
                return Flux.just(new AiToolDescriptor("generate_media", "图片/视频生成", "创建媒体任务。", true));
            }
        };
        when(registryProvider.getIfAvailable()).thenReturn(registry);

        var listed = capabilities.list().collectList().block();

        assertThat(listed).isNotNull();
        assertThat(listed).extracting(item -> item.key())
                .containsExactly("chat", "video", "generate_media");
        assertThat(listed.get(1).enabled()).isFalse();
        assertThat(listed.get(1).updatedAt()).isEqualTo(NOW.plusSeconds(30));
        assertThat(listed.getFirst().modelCount()).isEqualTo(1);
        assertThat(listed.get(1).modelCount()).isEqualTo(2);
        assertThat(listed.getLast().source()).isEqualTo("tool");
    }

    @Test
    void dropsModelsOutsideTheOfficialMatrix() {
        when(models.findAvailableByCapability("video"))
                .thenReturn(Flux.just(
                        available("dashscope/wan2.7-image", "dashscope", "wan2.7-image", "video"),
                        available("minimax/MiniMax-H3", "minimax", "MiniMax-H3", "video")));

        var listed = capabilities.list().collectList().block();

        assertThat(listed).isNotNull();
        assertThat(listed).extracting(item -> item.key()).containsExactly("video");
        assertThat(listed.getFirst().modelCount()).isEqualTo(1);
    }

    @Test
    void listsTheOfficialModelsOfOneCapability() {
        when(models.findAvailableByCapability("video"))
                .thenReturn(Flux.just(available("minimax/MiniMax-H3", "minimax", "MiniMax-H3", "video")));

        var items = capabilities.models("video").collectList().block();

        assertThat(items).isNotNull();
        assertThat(items).hasSize(1);
        assertThat(items.getFirst().logicalName()).isEqualTo("minimax/MiniMax-H3");
        assertThat(items.getFirst().provider()).isEqualTo("minimax");
        assertThat(items.getFirst().upstreamModelKey()).isEqualTo("MiniMax-H3");
        assertThat(items.getFirst().capability()).isEqualTo("video");
    }

    @Test
    void rejectsAnUnknownCapabilityForTheModelList() {
        StepVerifier.create(capabilities.models("missing"))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(404);
                            assertThat(api.getCode()).isEqualTo("ai-capability-not-found");
                        }))
                .verify();

        verify(models, never()).findAvailableByCapability(any());
    }

    @Test
    void reportsOnlyExplicitlyDisabledCapabilityKeys() {
        when(states.findAll())
                .thenReturn(Flux.just(
                        new AiCapabilityState("video", false, NOW),
                        new AiCapabilityState("chat", true, NOW)));

        assertThat(capabilities.disabledKeys().block()).containsExactly("video");
    }

    @Test
    void treatsMissingStateAsEnabledAndPersistedStateAsAuthoritative() {
        assertThat(capabilities.isEnabled("chat").block()).isTrue();
        when(states.findByKey("video"))
                .thenReturn(Mono.just(new AiCapabilityState("video", false, NOW)));

        assertThat(capabilities.isEnabled("video").block()).isFalse();
        assertThat(capabilities.isEnabled(" ").block()).isFalse();
    }

    @Test
    void updatesAnExistingCapabilityWithItsPersistedResult() {
        when(models.findAvailableByCapability("video"))
                .thenReturn(Flux.just(available("minimax/MiniMax-H3", "minimax", "MiniMax-H3", "video")));
        when(states.upsert("video", false, NOW))
                .thenReturn(Mono.just(new AiCapabilityState("video", false, NOW)));

        var updated = capabilities.update("video", new AiCapabilityStatusRequest(false)).block();

        assertThat(updated).isNotNull();
        assertThat(updated.enabled()).isFalse();
        assertThat(updated.modelCount()).isEqualTo(1);
        verify(states).upsert("video", false, NOW);
    }

    @Test
    void rejectsAnUnknownCapabilityWithoutWritingState() {
        StepVerifier.create(capabilities.update("missing", new AiCapabilityStatusRequest(false)))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(404);
                            assertThat(api.getCode()).isEqualTo("ai-capability-not-found");
                        }))
                .verify();

        verify(states, never()).upsert(any(), anyBoolean(), any());
    }

    @Test
    void rejectsAMissingEnabledFlagWithoutReadingModels() {
        StepVerifier.create(capabilities.update("video", new AiCapabilityStatusRequest(null)))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(400);
                            assertThat(api.getCode()).isEqualTo("ai-capability-enabled-required");
                        }))
                .verify();

        verifyNoInteractions(models, states);
    }

    private static AvailableModel available(
            String logicalName, String provider, String upstreamModelKey, String capability) {
        return new AvailableModel(
                UUID.randomUUID(),
                logicalName,
                logicalName,
                "active",
                Map.of(capability, Map.of()),
                provider,
                upstreamModelKey,
                NOW);
    }
}
