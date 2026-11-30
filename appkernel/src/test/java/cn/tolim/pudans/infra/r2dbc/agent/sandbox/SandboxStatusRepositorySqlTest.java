package cn.tolim.pudans.infra.r2dbc.agent.sandbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.Sandbox;
import io.r2dbc.spi.Row;
import io.r2dbc.spi.RowMetadata;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BiFunction;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.r2dbc.core.RowsFetchSpec;
import reactor.core.publisher.Flux;

@ExtendWith(MockitoExtension.class)
class SandboxStatusRepositorySqlTest {

    @Mock
    DatabaseClient databaseClient;

    @Mock
    DatabaseClient.GenericExecuteSpec executeSpec;

    @Mock
    RowsFetchSpec<SandboxStatusRepository.StatusTotal> rows;

    private final List<String> queries = new ArrayList<>();

    private final AtomicReference<BiFunction<Row, RowMetadata, SandboxStatusRepository.StatusTotal>> mapper =
            new AtomicReference<>();

    private SandboxStatusRepository repository;

    @BeforeEach
    void setUp() {
        repository = new SandboxStatusRepository(databaseClient);
        when(databaseClient.sql(anyString())).thenAnswer(invocation -> {
            queries.add(invocation.getArgument(0));
            return executeSpec;
        });
        when(executeSpec.map(ArgumentMatchers
                        .<BiFunction<Row, RowMetadata, SandboxStatusRepository.StatusTotal>>any()))
                .thenAnswer(invocation -> {
                    mapper.set(invocation.getArgument(0));
                    return rows;
                });
    }

    @Test
    void groupsAllSandboxStatusesWithoutFilters() {
        when(rows.all()).thenReturn(Flux.empty());

        assertThat(repository.countByStatus().collectList().block()).isEmpty();

        assertThat(queries).hasSize(1);
        assertThat(queries.getLast())
                .contains("FROM sandbox_sessions", "GROUP BY status")
                .doesNotContain("WHERE", "owner_id", "workspace_id");
    }

    @Test
    void mapsStatusCodeAndTotal() {
        var ready = mock(Row.class);
        when(ready.get("status", String.class)).thenReturn("ready");
        when(ready.get("total", Long.class)).thenReturn(3L);
        var running = mock(Row.class);
        when(running.get("status", String.class)).thenReturn("running");
        when(running.get("total", Long.class)).thenReturn(2L);
        var metadata = mock(RowMetadata.class);
        when(rows.all()).thenReturn(Flux.defer(() -> Flux.just(
                mapper.get().apply(ready, metadata),
                mapper.get().apply(running, metadata))));

        assertThat(repository.countByStatus().collectList().block())
                .containsExactly(
                        new SandboxStatusRepository.StatusTotal(Sandbox.Status.READY, 3L),
                        new SandboxStatusRepository.StatusTotal(Sandbox.Status.RUNNING, 2L));
    }
}
