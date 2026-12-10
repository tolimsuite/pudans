package cn.tolim.pudans.core.ai.endpoint;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.dto.AiCapabilityDescriptor;
import cn.tolim.pudans.contract.ai.dto.AiCapabilityModelItem;
import cn.tolim.pudans.contract.ai.dto.AiCapabilityStatusRequest;
import cn.tolim.pudans.core.ai.catalog.AiCapabilities;
import cn.tolim.pudans.core.ai.catalog.AiOfficialModelDirectory;
import cn.tolim.pudans.infra.utils.ReactiveRequestIdentity;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class AiCapabilityEndpointTest {

    @Mock
    AiCapabilities capabilities;

    @Mock
    ReactiveRequestIdentity identity;

    private final AiOfficialModelDirectory officialModels = new AiOfficialModelDirectory();

    private WebTestClient client;

    @BeforeEach
    void setUp() {
        var endpoint = new AiCapabilityEndpoint(capabilities, officialModels, identity);
        client = WebTestClient.bindToRouterFunction(endpoint.endpoint()).build();
    }

    @Test
    void listsDerivedCapabilities() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(capabilities.list())
                .thenReturn(Flux.just(new AiCapabilityDescriptor(
                        "video",
                        "视频",
                        "由 4 个可用模型提供。",
                        "model",
                        false,
                        4,
                        Instant.parse("2026-11-25T02:00:00Z"))));

        client.get()
                .uri("/capabilities")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$[0].key")
                .isEqualTo("video")
                .jsonPath("$[0].enabled")
                .isEqualTo(false)
                .jsonPath("$[0].modelCount")
                .isEqualTo(4);
    }

    @Test
    void listsTheOfficialModelMatrix() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));

        client.get()
                .uri("/capabilities/-/official-matrix")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$[0].capability")
                .isEqualTo("chat")
                .jsonPath("$[0].provider")
                .isEqualTo("deepseek")
                .jsonPath("$[0].upstreamModelKeys")
                .isArray();
    }

    @Test
    void listsTheOfficialModelsOfACapability() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(capabilities.models("video"))
                .thenReturn(Flux.just(new AiCapabilityModelItem(
                        java.util.UUID.randomUUID(),
                        "minimax/MiniMax-H3",
                        "MiniMax H3",
                        "video",
                        "minimax",
                        "MiniMax-H3",
                        "active",
                        Instant.parse("2026-11-25T02:00:00Z"))));

        client.get()
                .uri("/capabilities/video/models")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$[0].displayName")
                .isEqualTo("MiniMax H3")
                .jsonPath("$[0].provider")
                .isEqualTo("minimax")
                .jsonPath("$[0].capability")
                .isEqualTo("video");
    }

    @Test
    void updatesCapabilityStatus() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(capabilities.update(eq("video"), any(AiCapabilityStatusRequest.class)))
                .thenReturn(Mono.just(new AiCapabilityDescriptor(
                        "video", "视频", null, "model", false, 4, Instant.parse("2026-11-25T02:00:00Z"))));

        client.put()
                .uri("/capabilities/video/status")
                .bodyValue(new AiCapabilityStatusRequest(false))
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.key")
                .isEqualTo("video")
                .jsonPath("$.enabled")
                .isEqualTo(false);
    }

    @Test
    void rejectsAnEmptyStatusBody() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));

        client.put()
                .uri("/capabilities/video/status")
                .exchange()
                .expectStatus()
                .isBadRequest();
    }
}
