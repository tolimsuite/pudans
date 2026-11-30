package cn.tolim.pudans.infra.r2dbc.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import io.r2dbc.spi.Row;
import io.r2dbc.spi.RowMetadata;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BiFunction;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.r2dbc.core.RowsFetchSpec;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class AiChannelModelRepositorySqlTest {

    @Mock
    DatabaseClient databaseClient;

    @Mock
    DatabaseClient.GenericExecuteSpec executeSpec;

    @Mock
    RowsFetchSpec<Long> rows;

    private final List<String> queries = new ArrayList<>();

    private AiChannelModelRepository repository;

    @BeforeEach
    void setUp() {
        repository = new AiChannelModelRepository(databaseClient);
        when(databaseClient.sql(anyString())).thenAnswer(invocation -> {
            queries.add(invocation.getArgument(0));
            return executeSpec;
        });
        when(executeSpec.map(ArgumentMatchers.<BiFunction<Row, RowMetadata, Long>>any()))
                .thenReturn(rows);
    }

    @Test
    void countsDistinctModelIdsAcrossAllChannelsWithoutFilters() {
        when(rows.one()).thenReturn(Mono.just(9L));

        assertThat(repository.countDistinctModelIds().block()).isEqualTo(9L);

        assertThat(queries).hasSize(1);
        assertThat(queries.getLast())
                .contains("COUNT(DISTINCT model_id)", "FROM ai_channel_models")
                .doesNotContain("WHERE", "enabled", "channel_id");
    }

    @Test
    void returnsZeroWhenNoChannelModelRowsExist() {
        when(rows.one()).thenReturn(Mono.empty());

        assertThat(repository.countDistinctModelIds().block()).isZero();

        assertThat(queries.getLast()).doesNotContain("WHERE", "enabled", "channel_id");
    }
}
