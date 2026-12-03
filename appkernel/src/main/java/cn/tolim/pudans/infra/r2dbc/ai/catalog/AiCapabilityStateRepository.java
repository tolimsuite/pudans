package cn.tolim.pudans.infra.r2dbc.ai.catalog;

import static cn.tolim.pudans.infra.r2dbc.ai.AiSqlSupport.instant;
import static cn.tolim.pudans.infra.r2dbc.ai.AiSqlSupport.utc;

import cn.tolim.pudans.contract.ai.AiCapabilityState;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.stereotype.Repository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Repository
@RequiredArgsConstructor
public class AiCapabilityStateRepository {

    private static final String COLUMNS = """
            SELECT capability_key, enabled, updated_at
              FROM ai_capability_states
            """;

    private final DatabaseClient databaseClient;

    public Flux<AiCapabilityState> findAll() {
        return databaseClient
                .sql(COLUMNS + " ORDER BY capability_key")
                .map((row, metadata) -> map(row))
                .all();
    }

    public Mono<AiCapabilityState> findByKey(String capabilityKey) {
        return databaseClient
                .sql(COLUMNS + " WHERE capability_key = :capabilityKey")
                .bind("capabilityKey", capabilityKey)
                .map((row, metadata) -> map(row))
                .one();
    }

    public Mono<AiCapabilityState> upsert(
            String capabilityKey, boolean enabled, Instant updatedAt) {
        return databaseClient
                .sql("""
                        INSERT INTO ai_capability_states (capability_key, enabled, updated_at)
                        VALUES (:capabilityKey, :enabled, :updatedAt)
                        ON CONFLICT (capability_key)
                        DO UPDATE SET enabled = EXCLUDED.enabled,
                                      updated_at = EXCLUDED.updated_at
                        RETURNING capability_key, enabled, updated_at
                        """)
                .bind("capabilityKey", capabilityKey)
                .bind("enabled", enabled)
                .bind("updatedAt", utc(updatedAt))
                .map((row, metadata) -> map(row))
                .one();
    }

    private static AiCapabilityState map(io.r2dbc.spi.Row row) {
        return new AiCapabilityState(
                row.get("capability_key", String.class),
                Boolean.TRUE.equals(row.get("enabled", Boolean.class)),
                instant(row.get("updated_at", java.time.OffsetDateTime.class)));
    }
}
