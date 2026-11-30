package cn.tolim.pudans.infra.r2dbc.creation;

import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.contract.creation.Subject;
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
public class SubjectRepository {

    private static final String SUBJECT_COLUMNS = """
            id, owner_id, workspace_id, name, description, kind,
                avatar_asset_id, tags_jsonb::text AS tags_json,
                metadata_jsonb::text AS metadata_json, status, visibility,
                created_at, updated_at
            """;

    private static final String INSERT_SQL = """
            INSERT INTO subjects (
                id, owner_id, workspace_id, name, description, kind,
                avatar_asset_id, tags_jsonb, metadata_jsonb, status, visibility,
                created_at, updated_at)
            VALUES (
                :id, :ownerId, :workspaceId, :name, :description, :kind,
                CAST(:avatarAssetId AS uuid), CAST(:tags AS jsonb), CAST(:metadata AS jsonb),
                :status, :visibility, :createdAt, :updatedAt)
            RETURNING %s
            """.formatted(SUBJECT_COLUMNS);

    private static final String UPDATE_SQL = """
            UPDATE subjects
               SET name = :name,
                   description = :description,
                   kind = :kind,
                   avatar_asset_id = CAST(:avatarAssetId AS uuid),
                   tags_jsonb = CAST(:tags AS jsonb),
                   metadata_jsonb = CAST(:metadata AS jsonb),
                   visibility = :visibility,
                   updated_at = :updatedAt
             WHERE id = :id
               AND owner_id = :ownerId
               AND workspace_id = :workspaceId
               AND status <> :archivedStatus
            RETURNING %s
            """.formatted(SUBJECT_COLUMNS);

    private static final String ARCHIVE_SQL = """
            UPDATE subjects
               SET status = :archivedStatus,
                   updated_at = :updatedAt
             WHERE id = :id
               AND owner_id = :ownerId
               AND workspace_id = :workspaceId
            RETURNING %s
            """.formatted(SUBJECT_COLUMNS);

    private static final String FIND_SQL = """
            SELECT id, owner_id, workspace_id, name, description, kind,
                avatar_asset_id, tags_jsonb::text AS tags_json,
                metadata_jsonb::text AS metadata_json, status, visibility,
                created_at, updated_at
            FROM subjects
            WHERE id = :id
            """;

    private static final String LIST_SQL = """
            SELECT id, owner_id, workspace_id, name, description, kind,
                avatar_asset_id, tags_jsonb::text AS tags_json,
                metadata_jsonb::text AS metadata_json, status, visibility,
                created_at, updated_at
            FROM subjects
            WHERE (CAST(:ownerId AS varchar) IS NULL
                OR (owner_id = :ownerId AND workspace_id = :workspaceId))
                AND (CAST(:cursorTime AS timestamptz) IS NULL
                    OR (updated_at, id) < (CAST(:cursorTime AS timestamptz), CAST(:cursorId AS uuid)))
            ORDER BY updated_at DESC, id DESC
            LIMIT :fetchLimit
            """;

    private final DatabaseClient databaseClient;

    // 主体写入后回读整行，保证返回字段与查询一致。
    public Mono<Subject> insert(Subject subject) {
        var spec = databaseClient
                .sql(INSERT_SQL)
                .bind("id", subject.id())
                .bind("ownerId", subject.ownerId())
                .bind("workspaceId", subject.workspaceId())
                .bind("name", subject.name());
        spec = bindNullable(spec, "description", subject.description(), String.class);
        spec = spec.bind("kind", subject.kind());
        spec = bindNullable(spec, "avatarAssetId", subject.avatarAssetId(), UUID.class);
        spec = spec.bind("tags", CreationRows.jsonList(subject.tags()))
                .bind("metadata", CreationRows.jsonObject(subject.metadata()))
                .bind("status", subject.status())
                .bind("visibility", subject.visibility())
                .bind("createdAt", CreationRows.offset(subject.createdAt()))
                .bind("updatedAt", CreationRows.offset(subject.updatedAt()));
        return spec.map((row, metadata) -> map(row)).one();
    }

    // 更新只覆盖可编辑字段，归档状态由独立操作维护。
    public Mono<Subject> update(Subject subject) {
        var spec = databaseClient
                .sql(UPDATE_SQL)
                .bind("id", subject.id())
                .bind("ownerId", subject.ownerId())
                .bind("workspaceId", subject.workspaceId())
                .bind("name", subject.name());
        spec = bindNullable(spec, "description", subject.description(), String.class);
        spec = spec.bind("kind", subject.kind());
        spec = bindNullable(spec, "avatarAssetId", subject.avatarAssetId(), UUID.class);
        spec = spec.bind("tags", CreationRows.jsonList(subject.tags()))
                .bind("metadata", CreationRows.jsonObject(subject.metadata()))
                .bind("visibility", subject.visibility())
                .bind("archivedStatus", CreationValues.SUBJECT_STATUS_ARCHIVED)
                .bind("updatedAt", CreationRows.offset(subject.updatedAt()));
        return spec.map((row, metadata) -> map(row)).one();
    }

    // 归档保留历史引用，列表默认过滤已归档主体。
    public Mono<Subject> archive(
            UUID id, String ownerId, String workspaceId, Instant updatedAt) {
        return databaseClient
                .sql(ARCHIVE_SQL)
                .bind("id", id)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .bind("archivedStatus", CreationValues.SUBJECT_STATUS_ARCHIVED)
                .bind("updatedAt", CreationRows.offset(updatedAt))
                .map((row, metadata) -> map(row))
                .one();
    }

    public Mono<Subject> findById(UUID id) {
        return databaseClient
                .sql(FIND_SQL)
                .bind("id", id)
                .map((row, metadata) -> map(row))
                .one();
    }

    public Mono<List<Subject>> listMine(
            String ownerId,
            String workspaceId,
            CreationCursor.Position cursor,
            int fetchLimit) {
        return list(ownerId, workspaceId, cursor, fetchLimit);
    }

    public Mono<List<Subject>> listAll(CreationCursor.Position cursor, int fetchLimit) {
        return list(null, null, cursor, fetchLimit);
    }

    private Mono<List<Subject>> list(
            String ownerId,
            String workspaceId,
            CreationCursor.Position cursor,
            int fetchLimit) {
        var spec = databaseClient.sql(LIST_SQL);
        spec = ownerId == null
                ? spec.bindNull("ownerId", String.class).bindNull("workspaceId", String.class)
                : spec.bind("ownerId", ownerId).bind("workspaceId", workspaceId);
        if (cursor == null) {
            spec = spec.bindNull("cursorTime", OffsetDateTime.class).bindNull("cursorId", UUID.class);
        } else {
            spec = spec.bind("cursorTime", CreationRows.offset(cursor.sortTime()))
                    .bind("cursorId", cursor.id());
        }
        return spec.bind("fetchLimit", fetchLimit)
                .map((row, metadata) -> map(row))
                .all()
                .collectList();
    }

    private static Subject map(Row row) {
        return new Subject(
                CreationRows.uuid(row, "id"),
                row.get("owner_id", String.class),
                row.get("workspace_id", String.class),
                row.get("name", String.class),
                row.get("description", String.class),
                row.get("kind", String.class),
                CreationRows.uuid(row, "avatar_asset_id"),
                CreationRows.stringList(row.get("tags_json", String.class)),
                CreationRows.objectMap(row.get("metadata_json", String.class)),
                row.get("status", String.class),
                row.get("visibility", String.class),
                CreationRows.instant(row, "created_at"),
                CreationRows.instant(row, "updated_at"));
    }

    // 统一绑定可空参数，避免 R2DBC 对 null 的类型推断失败。
    private static DatabaseClient.GenericExecuteSpec bindNullable(
            DatabaseClient.GenericExecuteSpec spec, String name, Object value, Class<?> type) {
        return value == null ? spec.bindNull(name, type) : spec.bind(name, value);
    }
}
