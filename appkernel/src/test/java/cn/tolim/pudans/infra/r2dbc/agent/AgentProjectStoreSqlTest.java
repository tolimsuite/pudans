package cn.tolim.pudans.infra.r2dbc.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import cn.tolim.pudans.contract.agent.AgentProject;
import io.r2dbc.spi.Row;
import io.r2dbc.spi.RowMetadata;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.BiFunction;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.ArgumentMatchers;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.r2dbc.core.RowsFetchSpec;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class AgentProjectStoreSqlTest {

    private static final Instant NOW = Instant.parse("2026-11-27T00:00:00Z");

    @Mock
    DatabaseClient databaseClient;

    private final List<String> queries = new ArrayList<>();

    private final List<DatabaseClient.GenericExecuteSpec> specs = new ArrayList<>();

    private DatabaseClient.GenericExecuteSpec lastSpec;

    @BeforeEach
    void setUp() {
        lenient().when(databaseClient.sql(anyString())).thenAnswer(invocation -> {
            queries.add(invocation.getArgument(0));
            lastSpec = executeSpec();
            specs.add(lastSpec);
            return lastSpec;
        });
    }

    @Test
    void writesAssetIdsAsJsonbAndReadsThemAsText() {
        var store = new AgentProjectStore(databaseClient);
        var project = project(List.of(UUID.randomUUID()));

        store.insert(project).block();
        store.findOwned(project.id(), project.ownerId(), project.workspaceId()).block();
        store.list(project.ownerId(), project.workspaceId(), 100).collectList().block();

        assertThat(queries.get(0))
                .contains("INSERT INTO agent_projects")
                .contains("CAST(:assetIds AS jsonb)")
                .contains("asset_ids_jsonb::text AS asset_ids_json");
        assertThat(queries.get(1))
                .contains("FROM agent_projects")
                .contains("asset_ids_jsonb::text AS asset_ids_json")
                .contains("id = :id")
                .contains("owner_id = :ownerId")
                .contains("workspace_id = :workspaceId");
        assertThat(queries.get(2))
                .contains("owner_id = :ownerId")
                .contains("workspace_id = :workspaceId")
                .contains("LIMIT :limit");

        var assetIds = ArgumentCaptor.forClass(Object.class);
        verify(specs.getFirst()).bind(eq("assetIds"), assetIds.capture());
        assertThat((String) assetIds.getValue()).contains(project.assetIds().getFirst().toString());
    }

    @Test
    void bindsTheRequestedPageSize() {
        var store = new AgentProjectStore(databaseClient);
        var project = project(List.of());

        store.list(project.ownerId(), project.workspaceId(), 100).collectList().block();

        verify(lastSpec).bind("limit", 100);
    }

    private static AgentProject project(List<UUID> assetIds) {
        return new AgentProject(
                UUID.randomUUID(),
                "alice",
                "workspace-a",
                "Atlas",
                "Notes",
                assetIds,
                "active",
                NOW,
                NOW);
    }

    private static DatabaseClient.GenericExecuteSpec executeSpec() {
        var spec = mock(DatabaseClient.GenericExecuteSpec.class);
        lenient().when(spec.bind(anyString(), any())).thenReturn(spec);
        lenient().when(spec.bindNull(anyString(), any(Class.class))).thenReturn(spec);
        lenient().when(spec.map(ArgumentMatchers.<BiFunction<Row, RowMetadata, Object>>any()))
                .thenReturn(new EmptyRows<>());
        return spec;
    }

    private record EmptyRows<T>() implements RowsFetchSpec<T> {

        @Override
        public Mono<T> one() {
            return Mono.empty();
        }

        @Override
        public Mono<T> first() {
            return Mono.empty();
        }

        @Override
        public Flux<T> all() {
            return Flux.empty();
        }
    }
}
