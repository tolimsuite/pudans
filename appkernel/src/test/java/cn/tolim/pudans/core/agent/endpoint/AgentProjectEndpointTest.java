package cn.tolim.pudans.core.agent.endpoint;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.AgentProject;
import cn.tolim.pudans.contract.agent.dto.AgentProjectCreateRequest;
import cn.tolim.pudans.contract.agent.dto.AgentProjectPage;
import cn.tolim.pudans.core.agent.runtime.AgentProjectAudit;
import cn.tolim.pudans.core.agent.runtime.AgentProjects;
import cn.tolim.pudans.infra.utils.ReactiveRequestIdentity;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class AgentProjectEndpointTest {

    @Mock
    AgentProjects projects;

    @Mock
    AgentProjectAudit audits;

    @Mock
    ReactiveRequestIdentity identity;

    private WebTestClient client;

    @BeforeEach
    void setUp() {
        var endpoint = new AgentProjectEndpoint(projects, audits, identity);
        client = WebTestClient.bindToRouterFunction(endpoint.endpoint()).build();
    }

    @Test
    void createsAProjectForTheCurrentOwner() {
        var assetId = UUID.randomUUID();
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(projects.create(any(), any())).thenReturn(Mono.just(project(assetId)));
        when(audits.created(any(), any())).thenReturn(Mono.empty());

        client.post()
                .uri("/agentprojects/-/create")
                .header("Content-Type", "application/json")
                .bodyValue("{\"name\":\"Atlas\",\"assetIds\":[\"" + assetId + "\"]}")
                .exchange()
                .expectStatus()
                .isCreated()
                .expectBody()
                .jsonPath("$.name")
                .isEqualTo("Atlas")
                .jsonPath("$.ownerId")
                .isEqualTo("alice")
                .jsonPath("$.assetIds[0]")
                .isEqualTo(assetId.toString());

        var captor = ArgumentCaptor.forClass(AgentProjectCreateRequest.class);
        verify(projects).create(any(), captor.capture());
        assertThat(captor.getValue().assetIds()).containsExactly(assetId);
        verify(audits).created(any(), any());
    }

    @Test
    void listsProjectsForTheCurrentOwner() {
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(projects.list(any(), anyInt())).thenReturn(Mono.just(new AgentProjectPage(List.of(project()), 20)));

        client.get()
                .uri("/agentprojects/-/mine")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.items[0].name")
                .isEqualTo("Atlas");
    }

    @Test
    void readsOneProject() {
        var project = project();
        when(identity.resolve(any())).thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(projects.view(any(), any())).thenReturn(Mono.just(project));

        client.get()
                .uri("/agentprojects/{id}/view", project.id())
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.id")
                .isEqualTo(project.id().toString());
    }

    @Test
    void rejectsAnInvalidProjectIdentifier() {
        client.get()
                .uri("/agentprojects/not-a-uuid/view")
                .exchange()
                .expectStatus()
                .isBadRequest();
    }

    private static AgentProject project() {
        return project(UUID.randomUUID());
    }

    private static AgentProject project(UUID assetId) {
        return new AgentProject(
                UUID.randomUUID(),
                "alice",
                "workspace-a",
                "Atlas",
                null,
                List.of(assetId),
                "active",
                Instant.now(),
                Instant.now());
    }
}
