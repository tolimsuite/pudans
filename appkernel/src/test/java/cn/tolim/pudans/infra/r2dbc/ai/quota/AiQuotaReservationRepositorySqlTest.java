package cn.tolim.pudans.infra.r2dbc.ai.quota;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.AiQuotaReservation;
import io.r2dbc.spi.Row;
import io.r2dbc.spi.RowMetadata;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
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
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class AiQuotaReservationRepositorySqlTest {

    private static final Instant NOW = Instant.parse("2026-11-25T02:00:00Z");

    @Mock
    DatabaseClient databaseClient;

    @Mock
    DatabaseClient.GenericExecuteSpec executeSpec;

    @Mock
    RowsFetchSpec<AiQuotaReservation> rows;

    private final List<String> queries = new ArrayList<>();

    private AiQuotaReservationRepository repository;

    @BeforeEach
    void setUp() {
        repository = new AiQuotaReservationRepository(databaseClient);
        when(databaseClient.sql(anyString())).thenAnswer(invocation -> {
            queries.add(invocation.getArgument(0));
            return executeSpec;
        });
        when(executeSpec.bind(anyString(), any())).thenReturn(executeSpec);
        lenient().when(executeSpec.bindNull(anyString(), any(Class.class))).thenReturn(executeSpec);
        when(executeSpec.map(ArgumentMatchers.<BiFunction<Row, RowMetadata, AiQuotaReservation>>any()))
                .thenReturn(rows);
    }

    @Test
    void insertsAGenerationReservationUnderASingleStatementRunBudgetGuard() {
        var reservation = reservation();
        when(rows.one()).thenReturn(Mono.just(reservation));

        var result = repository
                .insertWithinGenerationBudget(reservation, BigDecimal.valueOf(100))
                .block();

        assertThat(result).isSameAs(reservation);
        assertThat(queries).hasSize(1);
        assertThat(queries.getLast())
                .contains("pg_advisory_xact_lock")
                .contains("hashtextextended")
                .contains("FROM budget")
                .contains("task_id IS NOT NULL")
                .contains("status IN ('reserved', 'settled')")
                .contains("SUM(")
                .contains("> :limit")
                .contains("RETURNING");
    }

    @Test
    void returnsEmptyWhenTheRunBudgetRejectsTheInsert() {
        when(rows.one()).thenReturn(Mono.empty());

        var result = repository
                .insertWithinGenerationBudget(reservation(), BigDecimal.valueOf(100))
                .block();

        assertThat(result).isNull();
    }

    @Test
    void releasesOnlyExpiredOrphansWithoutUnfinishedTaskOrAgentRunAssociations() {
        var first = reservation();
        var second = reservation();
        when(rows.all()).thenReturn(Flux.just(first, second));

        var result = repository.releaseExpiredOrphans(NOW, 100).collectList().block();

        assertThat(result).containsExactly(first, second);
        assertThat(queries).hasSize(1);
        assertThat(queries.getLast())
                .contains("UPDATE ai_quota_reservations reservation")
                .contains("candidate.status = 'reserved'")
                .contains("candidate.expires_at <= :now")
                .contains("FROM generation_tasks task")
                .contains("task.quota_reservation_id = candidate.id")
                .contains("task.finished_at IS NULL")
                .contains("FROM agent_runs run")
                .contains("run.quota_reservation_id = candidate.id")
                .contains("run.finished_at IS NULL")
                .contains("ORDER BY candidate.expires_at")
                .contains("LIMIT :limit")
                .contains("FOR UPDATE SKIP LOCKED")
                .contains("RETURNING");
    }

    @Test
    void settlesOnlyAReservedRowAndReturnsItsFinalState() {
        var settled = reservation("settled");
        when(executeSpec.then()).thenReturn(Mono.empty());
        when(rows.one()).thenReturn(Mono.just(settled));

        var result = repository
                .settle(UUID.randomUUID(), BigDecimal.TEN, 1, 1, NOW)
                .block();

        assertThat(result).isSameAs(settled);
        assertThat(queries).hasSize(2);
        assertThat(queries.get(0))
                .contains("UPDATE ai_quota_reservations")
                .contains("SET status = 'settled'")
                .contains("actual_credits = :actualCredits")
                .contains("actual_tool_calls = :actualToolCalls")
                .contains("actual_mcp_calls = :actualMcpCalls")
                .contains("settled_at = :settledAt")
                .contains("WHERE id = :id")
                .contains("status = 'reserved'");
        assertThat(queries.get(1)).contains("WHERE id = :id");
    }

    @Test
    void releasesOnlyAReservedRowAndReturnsItsFinalState() {
        var released = reservation("released");
        when(executeSpec.then()).thenReturn(Mono.empty());
        when(rows.one()).thenReturn(Mono.just(released));

        var result = repository.release(UUID.randomUUID()).block();

        assertThat(result).isSameAs(released);
        assertThat(queries).hasSize(2);
        assertThat(queries.get(0))
                .contains("UPDATE ai_quota_reservations")
                .contains("SET status = 'released'")
                .contains("actual_credits = 0")
                .contains("actual_tool_calls = 0")
                .contains("actual_mcp_calls = 0")
                .contains("WHERE id = :id")
                .contains("status = 'reserved'");
        assertThat(queries.get(1)).contains("WHERE id = :id");
    }

    private static AiQuotaReservation reservation() {
        return reservation("reserved");
    }

    private static AiQuotaReservation reservation(String status) {
        return new AiQuotaReservation(
                UUID.randomUUID(),
                "user",
                "alice",
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                BigDecimal.TEN,
                BigDecimal.ZERO,
                0,
                0,
                0,
                0,
                NOW,
                NOW.minusSeconds(86_400),
                status,
                "reserve-1",
                NOW.plusSeconds(900),
                NOW,
                null);
    }
}
