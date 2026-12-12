package cn.tolim.pudans.infra.r2dbc.creation;

import cn.tolim.pudans.contract.creation.Share;
import io.r2dbc.spi.Row;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.stereotype.Repository;
import reactor.core.publisher.Mono;

@Repository
@RequiredArgsConstructor
public class ShareRepository {

    private static final String COLUMNS = """
            id, token_hash, resource_type, resource_id, owner_id, workspace_id,
            created_at, expires_at, revoked_at, last_accessed_at, access_count
            """;

    private static final String INSERT_SQL = """
            INSERT INTO content_shares (
                id, token_hash, resource_type, resource_id, owner_id, workspace_id,
                created_at, expires_at, revoked_at, last_accessed_at, access_count)
            VALUES (
                :id, :tokenHash, :resourceType, :resourceId, :ownerId, :workspaceId,
                :createdAt, :expiresAt, :revokedAt, :lastAccessedAt, :accessCount)
            RETURNING
            """ + COLUMNS;

    private static final String FIND_BY_TOKEN_SQL =
            "SELECT " + COLUMNS + " FROM content_shares WHERE token_hash = :tokenHash";

    private static final String FIND_BY_ID_SQL =
            "SELECT " + COLUMNS + " FROM content_shares WHERE id = :id";

    private static final String LIST_OWNED_SQL =
            "SELECT " + COLUMNS + """
             FROM content_shares
            WHERE owner_id = :ownerId
              AND workspace_id = :workspaceId
            ORDER BY created_at DESC, id DESC
            """;

    private static final String REVOKE_SQL = """
            UPDATE content_shares
               SET revoked_at = :revokedAt
             WHERE id = :id
               AND owner_id = :ownerId
               AND workspace_id = :workspaceId
               AND revoked_at IS NULL
            RETURNING
            """ + COLUMNS;

    private static final String RECORD_ACCESS_SQL = """
            UPDATE content_shares
               SET last_accessed_at = :lastAccessedAt,
                   access_count = access_count + 1
             WHERE id = :id
            RETURNING
            """ + COLUMNS;

    private final DatabaseClient databaseClient;

    public Mono<Share> insert(Share share) {
        var spec = databaseClient
                .sql(INSERT_SQL)
                .bind("id", share.id())
                .bind("tokenHash", share.tokenHash())
                .bind("resourceType", share.resourceType())
                .bind("resourceId", share.resourceId())
                .bind("ownerId", share.ownerId())
                .bind("workspaceId", share.workspaceId())
                .bind("createdAt", CreationRows.offset(share.createdAt()))
                .bind("expiresAt", CreationRows.offset(share.expiresAt()))
                .bind("accessCount", share.accessCount());
        spec = bindNullable(spec, "revokedAt", CreationRows.offset(share.revokedAt()), OffsetDateTime.class);
        spec = bindNullable(spec, "lastAccessedAt", CreationRows.offset(share.lastAccessedAt()), OffsetDateTime.class);
        return spec.map((row, metadata) -> map(row))
                .one();
    }

    public Mono<Share> findByTokenHash(String tokenHash) {
        return databaseClient
                .sql(FIND_BY_TOKEN_SQL)
                .bind("tokenHash", tokenHash)
                .map((row, metadata) -> map(row))
                .one();
    }

    public Mono<Share> findById(UUID id) {
        return databaseClient
                .sql(FIND_BY_ID_SQL)
                .bind("id", id)
                .map((row, metadata) -> map(row))
                .one();
    }

    public Mono<List<Share>> listOwned(String ownerId, String workspaceId) {
        return databaseClient
                .sql(LIST_OWNED_SQL)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .map((row, metadata) -> map(row))
                .all()
                .collectList();
    }

    public Mono<Share> revoke(
            UUID id, String ownerId, String workspaceId, Instant revokedAt) {
        return databaseClient
                .sql(REVOKE_SQL)
                .bind("id", id)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .bind("revokedAt", CreationRows.offset(revokedAt))
                .map((row, metadata) -> map(row))
                .one();
    }

    public Mono<Share> recordAccess(UUID id, Instant lastAccessedAt) {
        return databaseClient
                .sql(RECORD_ACCESS_SQL)
                .bind("id", id)
                .bind("lastAccessedAt", CreationRows.offset(lastAccessedAt))
                .map((row, metadata) -> map(row))
                .one();
    }

    private static Share map(Row row) {
        return new Share(
                CreationRows.uuid(row, "id"),
                row.get("token_hash", String.class),
                row.get("resource_type", String.class),
                CreationRows.uuid(row, "resource_id"),
                row.get("owner_id", String.class),
                row.get("workspace_id", String.class),
                CreationRows.instant(row, "created_at"),
                CreationRows.instant(row, "expires_at"),
                CreationRows.instant(row, "revoked_at"),
                CreationRows.instant(row, "last_accessed_at"),
                row.get("access_count", Long.class));
    }

    private static DatabaseClient.GenericExecuteSpec bindNullable(
            DatabaseClient.GenericExecuteSpec spec, String name, Object value, Class<?> type) {
        return value == null ? spec.bindNull(name, type) : spec.bind(name, value);
    }
}
