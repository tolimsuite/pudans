package cn.tolim.pudans.infra.r2dbc.creation;

import cn.tolim.pudans.contract.creation.CreationValues;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.stereotype.Repository;
import reactor.core.publisher.Mono;

@Repository
@RequiredArgsConstructor
public class InteractionRepository {

    public record InteractionCount(boolean active, long count) {}

    public record WorkInteractions(UUID workId, boolean liked, boolean favorited) {}

    private static final String EXISTS_SQL = """
            SELECT EXISTS (
                SELECT 1 FROM work_interactions
                WHERE work_id = :workId AND owner_id = :ownerId AND interaction_type = :type
            ) AS active
            """;

    private static final String STATES_SQL = """
            SELECT work_id,
                bool_or(interaction_type = :likeType) AS liked,
                bool_or(interaction_type = :favoriteType) AS favorited
            FROM work_interactions
            WHERE owner_id = :ownerId
                AND interaction_type IN (:likeType, :favoriteType)
                AND work_id = ANY(string_to_array(:workIds, ',')::uuid[])
            GROUP BY work_id
            """;

    private static final String ADD_LIKE_SQL = """
            WITH changed AS (
                INSERT INTO work_interactions (
                    id, work_id, owner_id, workspace_id, interaction_type, metadata_jsonb, created_at)
                VALUES (
                    :id, :workId, :ownerId, :workspaceId, :interactionType,
                    CAST(:metadata AS jsonb), :createdAt)
                ON CONFLICT DO NOTHING
                RETURNING 1
            )
            UPDATE works
            SET like_count = like_count + (SELECT count(*) FROM changed),
                updated_at = :updatedAt
            WHERE id = :workId
            RETURNING like_count AS counter,
                ((SELECT count(*) FROM changed) > 0
                    OR EXISTS (
                        SELECT 1 FROM work_interactions
                        WHERE work_id = :workId AND owner_id = :ownerId
                            AND interaction_type = :interactionType)) AS active
            """;

    private static final String REMOVE_LIKE_SQL = """
            WITH changed AS (
                DELETE FROM work_interactions
                WHERE work_id = :workId AND owner_id = :ownerId
                    AND interaction_type = :interactionType
                RETURNING 1
            )
            UPDATE works
            SET like_count = GREATEST(like_count - (SELECT count(*) FROM changed), 0),
                updated_at = :updatedAt
            WHERE id = :workId
            RETURNING like_count AS counter, FALSE AS active
            """;

    private static final String ADD_FAVORITE_SQL = """
            WITH changed AS (
                INSERT INTO work_interactions (
                    id, work_id, owner_id, workspace_id, interaction_type, metadata_jsonb, created_at)
                VALUES (
                    :id, :workId, :ownerId, :workspaceId, :interactionType,
                    CAST(:metadata AS jsonb), :createdAt)
                ON CONFLICT DO NOTHING
                RETURNING 1
            )
            UPDATE works
            SET favorite_count = favorite_count + (SELECT count(*) FROM changed),
                updated_at = :updatedAt
            WHERE id = :workId
            RETURNING favorite_count AS counter,
                ((SELECT count(*) FROM changed) > 0
                    OR EXISTS (
                        SELECT 1 FROM work_interactions
                        WHERE work_id = :workId AND owner_id = :ownerId
                            AND interaction_type = :interactionType)) AS active
            """;

    private static final String REMOVE_FAVORITE_SQL = """
            WITH changed AS (
                DELETE FROM work_interactions
                WHERE work_id = :workId AND owner_id = :ownerId
                    AND interaction_type = :interactionType
                RETURNING 1
            )
            UPDATE works
            SET favorite_count = GREATEST(favorite_count - (SELECT count(*) FROM changed), 0),
                updated_at = :updatedAt
            WHERE id = :workId
            RETURNING favorite_count AS counter, FALSE AS active
            """;

    private static final String SHARE_SQL = """
            WITH changed AS (
                INSERT INTO work_interactions (
                    id, work_id, owner_id, workspace_id, interaction_type, metadata_jsonb, created_at)
                VALUES (
                    :id, :workId, :ownerId, :workspaceId, :interactionType,
                    CAST(:metadata AS jsonb), :createdAt)
                RETURNING 1
            )
            UPDATE works
            SET share_count = share_count + (SELECT count(*) FROM changed),
                updated_at = :updatedAt
            WHERE id = :workId
            RETURNING share_count AS counter
            """;

    private static final String REPORT_SQL = """
            INSERT INTO work_interactions (
                id, work_id, owner_id, workspace_id, interaction_type, metadata_jsonb, created_at)
            VALUES (
                :id, :workId, :ownerId, :workspaceId, :interactionType,
                CAST(:metadata AS jsonb), :createdAt)
            RETURNING id
            """;

    private static final String RECORD_VIEW_SQL = """
            WITH changed AS (
                INSERT INTO work_interactions (
                    id, work_id, owner_id, workspace_id, interaction_type, metadata_jsonb, created_at)
                VALUES (
                    :id, :workId, :ownerId, :workspaceId, :interactionType,
                    CAST(:metadata AS jsonb), :createdAt)
                RETURNING 1
            )
            UPDATE works
            SET view_count = view_count + (SELECT count(*) FROM changed)
            WHERE id = :workId
            RETURNING view_count AS counter
            """;

    private static final String FOLLOW_SQL = """
            INSERT INTO creator_follows (id, follower_id, creator_id, workspace_id, created_at)
            VALUES (:id, :followerId, :creatorId, :workspaceId, :createdAt)
            ON CONFLICT (follower_id, creator_id) DO NOTHING
            """;

    private static final String FOLLOW_EXISTS_SQL = """
            SELECT EXISTS (
                SELECT 1 FROM creator_follows
                WHERE follower_id = :followerId AND creator_id = :creatorId
            ) AS following
            """;

    private static final String FOLLOWER_COUNT_SQL = """
            SELECT count(*) AS follower_count
            FROM creator_follows
            WHERE creator_id = :creatorId
            """;

    private final DatabaseClient databaseClient;

    public Mono<Boolean> exists(UUID workId, String ownerId, String interactionType) {
        return databaseClient
                .sql(EXISTS_SQL)
                .bind("workId", workId)
                .bind("ownerId", ownerId)
                .bind("type", interactionType)
                .map((row, metadata) -> Boolean.TRUE.equals(row.get("active", Boolean.class)))
                .one();
    }

    public Mono<Map<UUID, WorkInteractions>> states(String ownerId, List<UUID> workIds) {
        if (workIds == null || workIds.isEmpty()) {
            return Mono.just(Map.of());
        }
        var ids = workIds.stream().map(UUID::toString).collect(Collectors.joining(","));
        return databaseClient
                .sql(STATES_SQL)
                .bind("ownerId", ownerId)
                .bind("likeType", CreationValues.INTERACTION_LIKE)
                .bind("favoriteType", CreationValues.INTERACTION_FAVORITE)
                .bind("workIds", ids)
                .map((row, metadata) -> new WorkInteractions(
                        CreationRows.uuid(row, "work_id"),
                        Boolean.TRUE.equals(row.get("liked", Boolean.class)),
                        Boolean.TRUE.equals(row.get("favorited", Boolean.class))))
                .all()
                .collectMap(WorkInteractions::workId, interactions -> interactions);
    }

    public Mono<InteractionCount> addLike(
            UUID workId, String ownerId, String workspaceId, Instant now) {
        return change(ADD_LIKE_SQL, workId, ownerId, workspaceId, CreationValues.INTERACTION_LIKE, now);
    }

    public Mono<InteractionCount> removeLike(UUID workId, String ownerId, Instant now) {
        return remove(REMOVE_LIKE_SQL, workId, ownerId, CreationValues.INTERACTION_LIKE, now);
    }

    public Mono<InteractionCount> addFavorite(
            UUID workId, String ownerId, String workspaceId, Instant now) {
        return change(
                ADD_FAVORITE_SQL, workId, ownerId, workspaceId, CreationValues.INTERACTION_FAVORITE, now);
    }

    public Mono<InteractionCount> removeFavorite(UUID workId, String ownerId, Instant now) {
        return remove(REMOVE_FAVORITE_SQL, workId, ownerId, CreationValues.INTERACTION_FAVORITE, now);
    }

    public Mono<Long> share(UUID workId, String ownerId, String workspaceId, Instant now) {
        return databaseClient
                .sql(SHARE_SQL)
                .bind("id", UUID.randomUUID())
                .bind("workId", workId)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .bind("interactionType", CreationValues.INTERACTION_SHARE)
                .bind("metadata", "{}")
                .bind("createdAt", CreationRows.offset(now))
                .bind("updatedAt", CreationRows.offset(now))
                .map((row, metadata) -> row.get("counter", Long.class))
                .one();
    }

    public Mono<UUID> report(
            UUID workId, String ownerId, String workspaceId, Map<String, Object> metadata, Instant now) {
        return databaseClient
                .sql(REPORT_SQL)
                .bind("id", UUID.randomUUID())
                .bind("workId", workId)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .bind("interactionType", CreationValues.INTERACTION_REPORT)
                .bind("metadata", CreationRows.jsonObject(metadata))
                .bind("createdAt", CreationRows.offset(now))
                .map((row, ignored) -> CreationRows.uuid(row, "id"))
                .one();
    }

    public Mono<Long> recordView(
            UUID workId, String ownerId, String workspaceId, Instant now) {
        return databaseClient
                .sql(RECORD_VIEW_SQL)
                .bind("id", UUID.randomUUID())
                .bind("workId", workId)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .bind("interactionType", CreationValues.INTERACTION_VIEW)
                .bind("metadata", "{}")
                .bind("createdAt", CreationRows.offset(now))
                .map((row, metadata) -> row.get("counter", Long.class))
                .one();
    }

    public Mono<Void> follow(
            String followerId, String creatorId, String workspaceId, Instant now) {
        return databaseClient
                .sql(FOLLOW_SQL)
                .bind("id", UUID.randomUUID())
                .bind("followerId", followerId)
                .bind("creatorId", creatorId)
                .bind("workspaceId", workspaceId)
                .bind("createdAt", CreationRows.offset(now))
                .then();
    }

    public Mono<Boolean> isFollowing(String followerId, String creatorId) {
        return databaseClient
                .sql(FOLLOW_EXISTS_SQL)
                .bind("followerId", followerId)
                .bind("creatorId", creatorId)
                .map((row, metadata) -> Boolean.TRUE.equals(row.get("following", Boolean.class)))
                .one();
    }

    public Mono<Long> followerCount(String creatorId) {
        return databaseClient
                .sql(FOLLOWER_COUNT_SQL)
                .bind("creatorId", creatorId)
                .map((row, metadata) -> row.get("follower_count", Long.class))
                .one();
    }

    private Mono<InteractionCount> change(
            String sql,
            UUID workId,
            String ownerId,
            String workspaceId,
            String interactionType,
            Instant now) {
        return databaseClient
                .sql(sql)
                .bind("id", UUID.randomUUID())
                .bind("workId", workId)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .bind("interactionType", interactionType)
                .bind("metadata", "{}")
                .bind("createdAt", CreationRows.offset(now))
                .bind("updatedAt", CreationRows.offset(now))
                .map((row, metadata) -> new InteractionCount(
                        Boolean.TRUE.equals(row.get("active", Boolean.class)),
                        row.get("counter", Long.class)))
                .one();
    }

    // 删除语句不含插入参数，只绑定语句中存在的占位符。
    private Mono<InteractionCount> remove(
            String sql, UUID workId, String ownerId, String interactionType, Instant now) {
        return databaseClient
                .sql(sql)
                .bind("workId", workId)
                .bind("ownerId", ownerId)
                .bind("interactionType", interactionType)
                .bind("updatedAt", CreationRows.offset(now))
                .map((row, metadata) -> new InteractionCount(
                        Boolean.TRUE.equals(row.get("active", Boolean.class)),
                        row.get("counter", Long.class)))
                .one();
    }
}
