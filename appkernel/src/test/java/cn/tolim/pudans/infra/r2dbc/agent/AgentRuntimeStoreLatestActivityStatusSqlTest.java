package cn.tolim.pudans.infra.r2dbc.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import io.r2dbc.spi.Row;
import io.r2dbc.spi.RowMetadata;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.BiFunction;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.r2dbc.core.RowsFetchSpec;
import reactor.core.publisher.Flux;

@ExtendWith(MockitoExtension.class)
class AgentRuntimeStoreLatestActivityStatusSqlTest {

    @Mock
    DatabaseClient databaseClient;

    @Mock
    DatabaseClient.GenericExecuteSpec spec;

    @Mock
    RowsFetchSpec<Map.Entry<UUID, String>> rows;

    private AgentRuntimeStore store;

    @BeforeEach
    void setUp() {
        store = new AgentRuntimeStore(databaseClient);
    }

    @Test
    void readsTheLatestActivityStatusForEachSessionInOneQuery() {
        var failed = UUID.randomUUID();
        var succeeded = UUID.randomUUID();
        var row = mock(Row.class);
        when(row.get("session_id", UUID.class)).thenReturn(failed);
        when(row.get("status", String.class)).thenReturn("failed");
        when(databaseClient.sql(anyString())).thenReturn(spec);
        when(spec.bind("sessionIds", List.of(failed, succeeded))).thenReturn(spec);
        when(spec.map(any(BiFunction.class))).thenReturn(rows);
        when(rows.all())
                .thenReturn(Flux.just(Map.entry(failed, "failed"), Map.entry(succeeded, "succeeded")));

        var result = store.latestActivityStatuses(List.of(failed, succeeded)).block();

        assertThat(result)
                .containsExactlyInAnyOrderEntriesOf(Map.of(failed, "failed", succeeded, "succeeded"));
        var sql = ArgumentCaptor.forClass(String.class);
        verify(databaseClient).sql(sql.capture());
        assertThat(sql.getValue())
                .contains("SELECT DISTINCT ON (session_id) session_id, status")
                .contains("FROM agent_runs")
                .contains("FROM generation_tasks")
                .contains("UNION ALL")
                .contains("WHERE session_id IN (:sessionIds)")
                .contains("ORDER BY session_id, created_at DESC");
        verify(spec).bind("sessionIds", List.of(failed, succeeded));

        @SuppressWarnings("unchecked")
        var mapper = ArgumentCaptor.forClass(BiFunction.class);
        verify(spec).map(mapper.capture());
        assertThat(mapper.getValue().apply(row, mock(RowMetadata.class)))
                .isEqualTo(Map.entry(failed, "failed"));
    }

    @Test
    void skipsTheQueryWhenNoSessionsAreGiven() {
        var result = store.latestActivityStatuses(List.of()).block();

        assertThat(result).isEmpty();
        verify(databaseClient, never()).sql(anyString());
    }
}
