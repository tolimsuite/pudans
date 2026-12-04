package cn.tolim.pudans.infra.r2dbc.creation;

import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.contract.creation.VoiceProfile;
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
public class VoiceRepository {

    private static final String VOICE_COLUMNS = """
            id, owner_id, workspace_id, name, kind, provider, provider_model_id,
                provider_voice_id, status, visibility, source_asset_id, consent_reference,
                design_prompt, metadata_jsonb::text AS metadata_json, created_at, updated_at,
                verified_at
            """;

    private static final String INSERT_SQL = """
            INSERT INTO voice_profiles (
                id, owner_id, workspace_id, name, kind, provider, provider_model_id,
                provider_voice_id, status, visibility, source_asset_id, consent_reference,
                design_prompt, metadata_jsonb, created_at, updated_at, verified_at)
            VALUES (
                :id, :ownerId, :workspaceId, :name, :kind, :provider, :providerModelId,
                :providerVoiceId, :status, :visibility, CAST(:sourceAssetId AS uuid),
                :consentReference, :designPrompt, CAST(:metadata AS jsonb), :createdAt,
                :updatedAt, :verifiedAt)
            RETURNING %s
            """.formatted(VOICE_COLUMNS);

    private static final String UPDATE_CONTENT_SQL = """
            UPDATE voice_profiles
               SET name = :name,
                   consent_reference = :consentReference,
                   design_prompt = :designPrompt,
                   metadata_jsonb = CAST(:metadata AS jsonb),
                   updated_at = :updatedAt
             WHERE id = :id
               AND owner_id = :ownerId
               AND workspace_id = :workspaceId
               AND status <> :disabledStatus
            RETURNING %s
            """.formatted(VOICE_COLUMNS);

    private static final String ARCHIVE_SQL = """
            UPDATE voice_profiles
               SET status = :archivedStatus,
                   visibility = :privateVisibility,
                   updated_at = :updatedAt
             WHERE id = :id
               AND owner_id = :ownerId
               AND workspace_id = :workspaceId
            RETURNING %s
            """.formatted(VOICE_COLUMNS);

    private static final String FIND_SQL = """
            SELECT %s
            FROM voice_profiles
            WHERE id = :id
            """.formatted(VOICE_COLUMNS);

    private static final String LIST_MINE_SQL = """
            SELECT %s
            FROM voice_profiles
            WHERE owner_id = :ownerId
              AND workspace_id = :workspaceId
              AND (CAST(:cursorTime AS timestamptz) IS NULL
                  OR (updated_at, id) < (CAST(:cursorTime AS timestamptz), CAST(:cursorId AS uuid)))
            ORDER BY updated_at DESC, id DESC
            LIMIT :fetchLimit
            """.formatted(VOICE_COLUMNS);

    private static final String LIST_PUBLIC_SQL = """
            SELECT %s
            FROM voice_profiles
            WHERE status = :activeStatus
              AND visibility = :publicVisibility
              AND (CAST(:cursorTime AS timestamptz) IS NULL
                  OR (updated_at, id) < (CAST(:cursorTime AS timestamptz), CAST(:cursorId AS uuid)))
            ORDER BY updated_at DESC, id DESC
            LIMIT :fetchLimit
            """.formatted(VOICE_COLUMNS);

    private static final String LIST_ALL_SQL = """
            SELECT %s
            FROM voice_profiles
            WHERE (CAST(:cursorTime AS timestamptz) IS NULL
                  OR (updated_at, id) < (CAST(:cursorTime AS timestamptz), CAST(:cursorId AS uuid)))
            ORDER BY updated_at DESC, id DESC
            LIMIT :fetchLimit
            """.formatted(VOICE_COLUMNS);

    private static final String PUBLISH_SQL = """
            UPDATE voice_profiles
               SET visibility = :publicVisibility,
                   updated_at = :updatedAt
             WHERE id = :id
               AND status = :activeStatus
            RETURNING %s
            """.formatted(VOICE_COLUMNS);

    private static final String DISABLE_SQL = """
            UPDATE voice_profiles
               SET status = :disabledStatus,
                   visibility = :privateVisibility,
                   updated_at = :updatedAt
             WHERE id = :id
            RETURNING %s
            """.formatted(VOICE_COLUMNS);

    private static final String DELETE_SQL = """
            DELETE FROM voice_profiles
             WHERE id = :id
            """;

    private final DatabaseClient databaseClient;

    // 插入后回读整行，保证返回字段与查询结果一致
    public Mono<VoiceProfile> insert(VoiceProfile voice) {
        var spec = databaseClient
                .sql(INSERT_SQL)
                .bind("id", voice.id())
                .bind("ownerId", voice.ownerId())
                .bind("workspaceId", voice.workspaceId())
                .bind("name", voice.name())
                .bind("kind", voice.kind())
                .bind("provider", voice.provider());
        spec = bindNullable(spec, "providerModelId", voice.providerModelId(), String.class);
        spec = bindNullable(spec, "providerVoiceId", voice.providerVoiceId(), String.class);
        spec = spec.bind("status", voice.status())
                .bind("visibility", voice.visibility());
        spec = bindNullable(spec, "sourceAssetId", voice.sourceAssetId(), UUID.class);
        spec = bindNullable(spec, "consentReference", voice.consentReference(), String.class);
        spec = bindNullable(spec, "designPrompt", voice.designPrompt(), String.class);
        spec = spec.bind("metadata", CreationRows.jsonObject(voice.metadata()))
                .bind("createdAt", CreationRows.offset(voice.createdAt()))
                .bind("updatedAt", CreationRows.offset(voice.updatedAt()));
        spec = bindNullable(
                spec, "verifiedAt", CreationRows.offset(voice.verifiedAt()), OffsetDateTime.class);
        return spec.map((row, metadata) -> map(row)).one();
    }

    // 仅更新可编辑内容，避免覆盖状态与可见性
    public Mono<VoiceProfile> updateContent(VoiceProfile voice) {
        var spec = databaseClient
                .sql(UPDATE_CONTENT_SQL)
                .bind("id", voice.id())
                .bind("ownerId", voice.ownerId())
                .bind("workspaceId", voice.workspaceId())
                .bind("name", voice.name());
        spec = bindNullable(spec, "consentReference", voice.consentReference(), String.class);
        spec = bindNullable(spec, "designPrompt", voice.designPrompt(), String.class);
        spec = spec.bind("metadata", CreationRows.jsonObject(voice.metadata()))
                .bind("disabledStatus", CreationValues.VOICE_STATUS_DISABLED)
                .bind("updatedAt", CreationRows.offset(voice.updatedAt()));
        return spec.map((row, metadata) -> map(row)).one();
    }

    // 归档是软删除并收回公开可见性
    public Mono<VoiceProfile> archive(
            UUID id, String ownerId, String workspaceId, Instant updatedAt) {
        return databaseClient
                .sql(ARCHIVE_SQL)
                .bind("id", id)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .bind("archivedStatus", CreationValues.VOICE_STATUS_ARCHIVED)
                .bind("privateVisibility", CreationValues.VISIBILITY_PRIVATE)
                .bind("updatedAt", CreationRows.offset(updatedAt))
                .map((row, metadata) -> map(row))
                .one();
    }

    // 详情查询不限定归属，归属校验由上层完成
    public Mono<VoiceProfile> findById(UUID id) {
        return databaseClient
                .sql(FIND_SQL)
                .bind("id", id)
                .map((row, metadata) -> map(row))
                .one();
    }

    // 按更新时间倒序游标分页，避免深分页偏移
    public Mono<List<VoiceProfile>> listMine(
            String ownerId,
            String workspaceId,
            CreationCursor.Position cursor,
            int fetchLimit) {
        var spec = databaseClient
                .sql(LIST_MINE_SQL)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId);
        return bindPage(spec, cursor, fetchLimit);
    }

    // 公开列表只暴露启用且公开的音色
    public Mono<List<VoiceProfile>> listPublic(
            CreationCursor.Position cursor, int fetchLimit) {
        var spec = databaseClient
                .sql(LIST_PUBLIC_SQL)
                .bind("activeStatus", CreationValues.VOICE_STATUS_ACTIVE)
                .bind("publicVisibility", CreationValues.VISIBILITY_PUBLIC);
        return bindPage(spec, cursor, fetchLimit);
    }

    // 管理端需要全量视图，不附加归属过滤
    public Mono<List<VoiceProfile>> listAll(
            CreationCursor.Position cursor, int fetchLimit) {
        return bindPage(databaseClient.sql(LIST_ALL_SQL), cursor, fetchLimit);
    }

    // 仅启用状态可发布，避免下架音色被重新上架
    public Mono<VoiceProfile> publish(UUID id, Instant updatedAt) {
        return databaseClient
                .sql(PUBLISH_SQL)
                .bind("id", id)
                .bind("activeStatus", CreationValues.VOICE_STATUS_ACTIVE)
                .bind("publicVisibility", CreationValues.VISIBILITY_PUBLIC)
                .bind("updatedAt", CreationRows.offset(updatedAt))
                .map((row, metadata) -> map(row))
                .one();
    }

    // 停用同时收回公开可见性
    public Mono<VoiceProfile> disable(UUID id, Instant updatedAt) {
        return databaseClient
                .sql(DISABLE_SQL)
                .bind("id", id)
                .bind("disabledStatus", CreationValues.VOICE_STATUS_DISABLED)
                .bind("privateVisibility", CreationValues.VISIBILITY_PRIVATE)
                .bind("updatedAt", CreationRows.offset(updatedAt))
                .map((row, metadata) -> map(row))
                .one();
    }

    public Mono<Boolean> delete(UUID id) {
        return databaseClient
                .sql(DELETE_SQL)
                .bind("id", id)
                .fetch()
                .rowsUpdated()
                .map(count -> count > 0);
    }

    // 无游标时显式绑定空值，保证 SQL 参数类型。
    private static Mono<List<VoiceProfile>> bindPage(
            DatabaseClient.GenericExecuteSpec spec,
            CreationCursor.Position cursor,
            int fetchLimit) {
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

    // 行映射统一解析可空标识与元数据。
    private static VoiceProfile map(Row row) {
        return new VoiceProfile(
                CreationRows.uuid(row, "id"),
                row.get("owner_id", String.class),
                row.get("workspace_id", String.class),
                row.get("name", String.class),
                row.get("kind", String.class),
                row.get("provider", String.class),
                row.get("provider_model_id", String.class),
                row.get("provider_voice_id", String.class),
                row.get("status", String.class),
                row.get("visibility", String.class),
                CreationRows.uuid(row, "source_asset_id"),
                row.get("consent_reference", String.class),
                row.get("design_prompt", String.class),
                CreationRows.objectMap(row.get("metadata_json", String.class)),
                CreationRows.instant(row, "created_at"),
                CreationRows.instant(row, "updated_at"),
                CreationRows.instant(row, "verified_at"));
    }

    // 空值显式绑定类型。
    private static DatabaseClient.GenericExecuteSpec bindNullable(
            DatabaseClient.GenericExecuteSpec spec, String name, Object value, Class<?> type) {
        return value == null ? spec.bindNull(name, type) : spec.bind(name, value);
    }
}
