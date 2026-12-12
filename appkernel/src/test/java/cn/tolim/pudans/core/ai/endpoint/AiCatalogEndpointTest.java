package cn.tolim.pudans.core.ai.endpoint;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.assertj.core.api.Assertions.assertThat;

import cn.tolim.pudans.contract.ai.dto.AiChatCatalog;
import cn.tolim.pudans.contract.ai.dto.AiCreationCatalog;
import cn.tolim.pudans.contract.ai.dto.AiModelCapability;
import cn.tolim.pudans.contract.ai.dto.AiToolDescriptor;
import cn.tolim.pudans.contract.creation.GenerationTask;
import cn.tolim.pudans.core.ai.catalog.AiCatalogs;
import cn.tolim.pudans.core.ai.catalog.AiCreationCatalogCache;
import cn.tolim.pudans.infra.utils.ReactiveRequestIdentity;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class AiCatalogEndpointTest {

    @Mock
    AiCatalogs catalogs;

    @Mock
    ReactiveRequestIdentity identity;

    private WebTestClient client;

    @BeforeEach
    void setUp() {
        var cache = new AiCreationCatalogCache(
                Duration.ofSeconds(60), Clock.fixed(Instant.parse("2026-12-12T00:00:00Z"), ZoneOffset.UTC));
        var endpoint = new AiCatalogEndpoint(catalogs, cache, identity);
        client = WebTestClient.bindToRouterFunction(endpoint.endpoint()).build();
    }

    @Test
    void returnsAnEmptyModelArrayWithoutAvailableModels() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(catalogs.models()).thenReturn(Flux.empty());

        client.get()
                .uri("/catalogs/-/models")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.length()")
                .isEqualTo(0);
    }

    @Test
    void returnsOneActiveModelCapability() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(catalogs.capability("h3-max"))
                .thenReturn(Mono.just(new AiModelCapability(
                        UUID.randomUUID(),
                        "minimax/MiniMax-H3-Max",
                        "MiniMax H3 Max",
                        null,
                        "minimax",
                        "AVAILABLE",
                        true,
                        "provider-catalog",
                        null,
                        List.of("video"),
                        List.of("text"),
                        false,
                        false,
                        List.of(new AiModelCapability.MediaCapability(
                                "video",
                                List.of("text"),
                                List.of(Map.of("key", "duration", "type", "integer")),
                                Map.of("duration", 4),
                                Map.of(),
                                false,
                                false,
                                4,
                                15,
                                List.of(),
                                null,
                                null)),
                        "unit_credit",
                        "video_second")));

        client.get()
                .uri("/catalogs/-/capabilities?model=h3-max")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.modelId")
                .isEqualTo("minimax/MiniMax-H3-Max")
                .jsonPath("$.media[0].durationMin")
                .isEqualTo(4)
                .jsonPath("$.pricingUnit")
                .isEqualTo("video_second");
    }

    @Test
    void rejectsMissingOrBlankCapabilityModelWithoutReadingCatalogs() {
        client.get()
                .uri("/catalogs/-/capabilities")
                .exchange()
                .expectStatus()
                .isBadRequest();
        client.get()
                .uri("/catalogs/-/capabilities?model=")
                .exchange()
                .expectStatus()
                .isBadRequest();

        verifyNoInteractions(catalogs, identity);
    }

    @Test
    void listsRegisteredAiTools() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(catalogs.tools())
                .thenReturn(Flux.just(new AiToolDescriptor(
                        "generate_media", "图片/视频生成", "创建真实媒体生成任务。", true)));

        client.get()
                .uri("/catalogs/-/tools")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$[0].key")
                .isEqualTo("generate_media")
                .jsonPath("$[0].enabled")
                .isEqualTo(true);
    }

    @Test
    void returnsAnEmptyCreationCatalogWithoutConfiguredEntries() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(catalogs.creation(GenerationTask.Operation.TEXT, "workspace-a"))
                .thenReturn(Mono.just(new AiCreationCatalog(List.of())));

        client.get()
                .uri("/catalogs/-/creation?mode=text")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.mediaModes.length()")
                .isEqualTo(0);
    }

    @Test
    void returnsTheConfiguredDefaultChatModel() {
        var modelId = UUID.randomUUID();
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(catalogs.chat("workspace-a"))
                .thenReturn(Mono.just(new AiChatCatalog(List.of(), modelId, List.of(), List.of(), List.of())));

        client.get()
                .uri("/catalogs/-/chat")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.defaultModelId")
                .isEqualTo(modelId.toString());
    }

    @Test
    void returnsTheAggregatedCreationCatalogWithoutMode() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(catalogs.creationAll("workspace-a")).thenReturn(Mono.just(new AiCreationCatalog(List.of())));

        client.get()
                .uri("/catalogs/-/creation")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.mediaModes.length()")
                .isEqualTo(0);
    }

    @Test
    void rejectsABlankCreationModeWithoutReturningModels() {
        client.get()
                .uri("/catalogs/-/creation?mode=")
                .exchange()
                .expectStatus()
                .isBadRequest();

        verifyNoInteractions(catalogs, identity);
    }

    @Test
    void filtersCreationModelsByModeQueryParameter() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(catalogs.creation(GenerationTask.Operation.EDIT, "workspace-a"))
                .thenReturn(Mono.just(new AiCreationCatalog(List.of())));

        client.get()
                .uri("/catalogs/-/creation?mode=edit")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.mediaModes.length()")
                .isEqualTo(0);
    }

    @Test
    void returnsNotModifiedWhenTheCreationCatalogEtagMatches() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(catalogs.creationAll("workspace-a")).thenReturn(Mono.just(new AiCreationCatalog(List.of())));
        var first = client.get()
                .uri("/catalogs/-/creation")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .returnResult();
        var etag = first.getResponseHeaders().getETag();
        assertThat(etag).isNotBlank();

        client.get()
                .uri("/catalogs/-/creation")
                .header(HttpHeaders.IF_NONE_MATCH, etag)
                .exchange()
                .expectStatus()
                .isNotModified();
    }

    @Test
    void rejectsUnknownCreationMode() {
        client.get()
                .uri("/catalogs/-/creation?mode=unknown")
                .exchange()
                .expectStatus()
                .isBadRequest();
    }
}
