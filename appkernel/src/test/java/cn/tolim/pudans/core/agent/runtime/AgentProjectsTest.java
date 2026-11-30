package cn.tolim.pudans.core.agent.runtime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.AgentProject;
import cn.tolim.pudans.contract.agent.dto.AgentProjectCreateRequest;
import cn.tolim.pudans.contract.creation.Asset;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.agent.AgentProjectStore;
import cn.tolim.pudans.infra.r2dbc.creation.AssetRepository;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class AgentProjectsTest {

    private static final RequestIdentity OWNER = new RequestIdentity("alice", "workspace-a");

    @Mock
    AgentProjectStore projects;

    @Mock
    AssetRepository assets;

    private AgentProjects service;

    @BeforeEach
    void setUp() {
        service = new AgentProjects(projects, assets);
    }

    @Test
    void createsAnOwnedActiveProjectWithTrimmedName() {
        when(projects.insert(any(AgentProject.class)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0)));

        var result = service.create(OWNER, new AgentProjectCreateRequest("  Atlas  ", "  Notes  ", null))
                .block();

        assertThat(result).isNotNull();
        assertThat(result.ownerId()).isEqualTo("alice");
        assertThat(result.workspaceId()).isEqualTo("workspace-a");
        assertThat(result.status()).isEqualTo("active");
        assertThat(result.name()).isEqualTo("Atlas");
        assertThat(result.description()).isEqualTo("Notes");
        assertThat(result.assetIds()).isEmpty();
    }

    @Test
    void createsAProjectWithOwnedAssets() {
        var assetId = UUID.randomUUID();
        when(assets.findOwned(assetId, OWNER)).thenReturn(Mono.just(asset(assetId)));
        when(projects.insert(any(AgentProject.class)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0)));

        var result = service
                .create(OWNER, new AgentProjectCreateRequest("Atlas", null, List.of(assetId)))
                .block();

        assertThat(result).isNotNull();
        assertThat(result.assetIds()).containsExactly(assetId);
    }

    @Test
    void rejectsAProjectAssetOwnedByAnotherUser() {
        var assetId = UUID.randomUUID();
        when(assets.findOwned(assetId, OWNER)).thenReturn(Mono.empty());

        StepVerifier.create(service.create(
                        OWNER, new AgentProjectCreateRequest("Atlas", null, List.of(assetId))))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> assertThat(api.getCode())
                                .isEqualTo("agent-project-asset-not-found")))
                .verify();
    }

    @Test
    void rejectsAProjectWithoutName() {
        StepVerifier.create(service.create(OWNER, new AgentProjectCreateRequest("  ", null, null)))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> assertThat(api.getCode())
                                .isEqualTo("agent-project-name-required")))
                .verify();
    }

    @Test
    void rejectsAProjectNameBeyondTheLimit() {
        var name = "a".repeat(121);

        StepVerifier.create(service.create(OWNER, new AgentProjectCreateRequest(name, null, null)))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> assertThat(api.getCode())
                                .isEqualTo("agent-project-name-too-long")))
                .verify();
    }

    @Test
    void listsOnlyProjectsOwnedByTheCurrentIdentity() {
        var project = project();
        when(projects.list("alice", "workspace-a", 100))
                .thenReturn(Flux.just(project));

        var result = service.list(OWNER, 500).block();

        assertThat(result).isNotNull();
        assertThat(result.limit()).isEqualTo(100);
        assertThat(result.items()).extracting(item -> item.id())
                .containsExactly(project.id());
    }

    @Test
    void hidesProjectsOwnedByAnotherUser() {
        var projectId = UUID.randomUUID();
        when(projects.findOwned(projectId, "alice", "workspace-a"))
                .thenReturn(Mono.empty());

        StepVerifier.create(service.view(OWNER, projectId))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> assertThat(api.getCode())
                                .isEqualTo("agent-project-not-found")))
                .verify();
    }

    private static AgentProject project() {
        return new AgentProject(
                UUID.randomUUID(),
                "alice",
                "workspace-a",
                "Atlas",
                null,
                List.of(),
                "active",
                Instant.parse("2026-11-27T00:00:00Z"),
                Instant.parse("2026-11-27T00:00:00Z"));
    }

    private static Asset asset(UUID id) {
        var now = Instant.parse("2026-11-27T00:00:00Z");
        return new Asset(
                id,
                "alice",
                "workspace-a",
                "document",
                "upload",
                "storage-file",
                null,
                null,
                "brief.pdf",
                null,
                null,
                Map.of(),
                "application/pdf",
                42L,
                null,
                null,
                null,
                List.of(),
                Map.of(),
                "active",
                now,
                now);
    }
}
