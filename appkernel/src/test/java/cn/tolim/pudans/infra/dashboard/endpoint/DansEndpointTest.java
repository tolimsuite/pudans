package cn.tolim.pudans.infra.dashboard.endpoint;

import static java.util.Map.entry;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.Sandbox;
import cn.tolim.pudans.core.agent.sandbox.SandboxGateway;
import cn.tolim.pudans.core.agent.sandbox.SandboxGateways;
import cn.tolim.pudans.infra.contract.dashboard.SandboxLiveSummary;
import cn.tolim.pudans.infra.r2dbc.agent.sandbox.SandboxStatusRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelModelRepository;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.web.reactive.server.WebTestClient;
import org.springframework.web.reactive.function.server.RequestPredicates;
import org.springframework.web.reactive.function.server.RouterFunctions;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class DansEndpointTest {

    @Mock
    AiChannelModelRepository aiChannelModelRepository;

    @Mock
    SandboxStatusRepository sandboxStatusRepository;

    @Mock
    SandboxGateway sandboxGateway;

    private DansEndpoint endpoint;

    private WebTestClient client;

    @BeforeEach
    void setUp() {
        when(sandboxGateway.provider()).thenReturn("e2b");
        endpoint = new DansEndpoint(
                aiChannelModelRepository,
                sandboxStatusRepository,
                new SandboxGateways(List.of(sandboxGateway)));
        client = WebTestClient.bindToRouterFunction(RouterFunctions.route()
                        .nest(
                                RequestPredicates.path("/apis/" + endpoint.groupVersion()),
                                () -> endpoint.endpoint())
                        .build())
                .build();
    }

    @Test
    void aggregateCountsAdaptedModelsAndEverySandboxStatus() {
        when(aiChannelModelRepository.countDistinctModelIds()).thenReturn(Mono.just(42L));
        when(sandboxStatusRepository.countByStatus())
                .thenReturn(Flux.just(
                        new SandboxStatusRepository.StatusTotal(Sandbox.Status.PROVISIONING, 1L),
                        new SandboxStatusRepository.StatusTotal(Sandbox.Status.READY, 3L),
                        new SandboxStatusRepository.StatusTotal(Sandbox.Status.RUNNING, 1L),
                        new SandboxStatusRepository.StatusTotal(Sandbox.Status.STOPPED, 1L),
                        new SandboxStatusRepository.StatusTotal(Sandbox.Status.FAILED, 1L)));

        var overview = endpoint.aggregate().block();

        assertThat(overview).isNotNull();
        assertThat(overview.adaptedModels()).isEqualTo(42L);
        assertThat(overview.sandboxes().total()).isEqualTo(7L);
        assertThat(overview.liveSandboxes().status())
                .isEqualTo(SandboxLiveSummary.NOT_CONFIGURED);
        assertThat(overview.liveSandboxes().running()).isNull();
        assertThat(overview.sandboxes().statuses())
                .containsExactly(
                        entry("requested", 0L),
                        entry("provisioning", 1L),
                        entry("ready", 3L),
                        entry("running", 1L),
                        entry("snapshotting", 0L),
                        entry("stopped", 1L),
                        entry("expired", 0L),
                        entry("failed", 1L),
                        entry("cancelled", 0L),
                        entry("resuming", 0L));
    }

    @Test
    void aggregateReturnsZeroCountersWhenNothingWasImportedOrProvisioned() {
        when(aiChannelModelRepository.countDistinctModelIds()).thenReturn(Mono.just(0L));
        when(sandboxStatusRepository.countByStatus()).thenReturn(Flux.empty());

        var overview = endpoint.aggregate().block();

        assertThat(overview).isNotNull();
        assertThat(overview.adaptedModels()).isZero();
        assertThat(overview.sandboxes().total()).isZero();
        assertThat(overview.liveSandboxes().status())
                .isEqualTo(SandboxLiveSummary.NOT_CONFIGURED);
        assertThat(overview.sandboxes().statuses())
                .hasSize(Sandbox.Status.values().length)
                .allSatisfy((status, total) -> assertThat(total).isZero());
        assertThat(overview.sandboxes().statuses().keySet())
                .containsExactly(
                        "requested",
                        "provisioning",
                        "ready",
                        "running",
                        "snapshotting",
                        "stopped",
                        "expired",
                        "failed",
                        "cancelled",
                        "resuming");
    }

    @Test
    void servesTheOverviewUnderTheVersionedApiPrefix() {
        when(aiChannelModelRepository.countDistinctModelIds()).thenReturn(Mono.just(12L));
        when(sandboxStatusRepository.countByStatus())
                .thenReturn(Flux.just(
                        new SandboxStatusRepository.StatusTotal(Sandbox.Status.READY, 2L),
                        new SandboxStatusRepository.StatusTotal(Sandbox.Status.FAILED, 1L)));

        client.get()
                .uri("/apis/" + endpoint.groupVersion() + "/dans/-/overview")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.adaptedModels")
                .isEqualTo(12)
                .jsonPath("$.sandboxes.total")
                .isEqualTo(3)
                .jsonPath("$.sandboxes.statuses.ready")
                .isEqualTo(2)
                .jsonPath("$.sandboxes.statuses.requested")
                .isEqualTo(0)
                .jsonPath("$.liveSandboxes.status")
                .isEqualTo(SandboxLiveSummary.NOT_CONFIGURED);
    }

    @Test
    void reportsTheRealtimeRunningCountWhenTheE2bProviderIsConfigured() {
        when(sandboxGateway.configured()).thenReturn(true);
        when(sandboxGateway.liveRunning()).thenReturn(Mono.just(3L));
        when(aiChannelModelRepository.countDistinctModelIds()).thenReturn(Mono.just(7L));
        when(sandboxStatusRepository.countByStatus()).thenReturn(Flux.empty());

        var overview = endpoint.aggregate().block();

        assertThat(overview).isNotNull();
        assertThat(overview.liveSandboxes().status()).isEqualTo(SandboxLiveSummary.OK);
        assertThat(overview.liveSandboxes().running()).isEqualTo(3L);
        assertThat(overview.sandboxes().total()).isZero();
    }

    @Test
    void reportsUnavailableInsteadOfZeroWhenTheRealtimeQueryFails() {
        when(sandboxGateway.configured()).thenReturn(true);
        when(sandboxGateway.liveRunning())
                .thenReturn(Mono.error(new IllegalStateException("provider timeout")));
        when(aiChannelModelRepository.countDistinctModelIds()).thenReturn(Mono.just(7L));
        when(sandboxStatusRepository.countByStatus()).thenReturn(Flux.empty());

        var overview = endpoint.aggregate().block();

        assertThat(overview).isNotNull();
        assertThat(overview.liveSandboxes().status())
                .isEqualTo(SandboxLiveSummary.UNAVAILABLE);
        assertThat(overview.liveSandboxes().running()).isNull();
    }

    @Test
    void returnsInternalServerErrorWhenAggregationFails() {
        when(aiChannelModelRepository.countDistinctModelIds())
                .thenReturn(Mono.error(new IllegalStateException("database unavailable")));
        when(sandboxStatusRepository.countByStatus()).thenReturn(Flux.empty());

        client.get()
                .uri("/apis/" + endpoint.groupVersion() + "/dans/-/overview")
                .exchange()
                .expectStatus()
                .is5xxServerError();
    }
}
