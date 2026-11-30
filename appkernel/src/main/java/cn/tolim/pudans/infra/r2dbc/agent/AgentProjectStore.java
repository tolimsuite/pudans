package cn.tolim.pudans.infra.r2dbc.agent;

import cn.tolim.pudans.contract.agent.AgentProject;
import cn.tolim.pudans.infra.contract.utils.JsonUtils;
import com.fasterxml.jackson.core.type.TypeReference;
import io.r2dbc.spi.Row;
import io.r2dbc.spi.RowMetadata;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.stereotype.Repository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Repository
@RequiredArgsConstructor
public class AgentProjectStore {

    private static final TypeReference<List<UUID>> ASSET_IDS = new TypeReference<>() {};

    private static final String COLUMNS = """
            id, owner_id, workspace_id, name, description,
            asset_ids_jsonb::text AS asset_ids_json, status, created_at, updated_at
            """;

    private static final String INSERT = """
            INSERT INTO agent_projects (
                id, owner_id, workspace_id, name, description, asset_ids_jsonb,
                status, created_at, updated_at)
            VALUES (
                :id, :ownerId, :workspaceId, :name, :description, CAST(:assetIds AS jsonb),
                :status, :createdAt, :updatedAt)
            RETURNING
            """ + COLUMNS;

    private static final String LIST = "SELECT " + COLUMNS + """
            FROM agent_projects
            WHERE owner_id = :ownerId
              AND workspace_id = :workspaceId
            ORDER BY updated_at DESC, id DESC
            LIMIT :limit
            """;

    private static final String FIND_OWNED = "SELECT " + COLUMNS + """
            FROM agent_projects
            WHERE id = :id
              AND owner_id = :ownerId
              AND workspace_id = :workspaceId
            """;

    private final DatabaseClient databaseClient;

    // 新增项目时显式转换 JSONB，避免字符串参数被 PostgreSQL 当作 varchar。
    public Mono<AgentProject> insert(AgentProject project) {
        var spec = databaseClient
                .sql(INSERT)
                .bind("id", project.id())
                .bind("ownerId", project.ownerId())
                .bind("workspaceId", project.workspaceId())
                .bind("name", project.name())
                .bind("assetIds", assetIdsJson(project.assetIds()));
        spec = bindNullable(spec, "description", project.description(), String.class);
        spec = spec.bind("status", project.status())
                .bind("createdAt", offset(project.createdAt()))
                .bind("updatedAt", offset(project.updatedAt()));
        return spec.map(AgentProjectStore::project).one();
    }

    // 按归属倒序返回项目，limit 由领域层统一收敛。
    public Flux<AgentProject> list(String ownerId, String workspaceId, int limit) {
        return databaseClient
                .sql(LIST)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .bind("limit", limit)
                .map(AgentProjectStore::project)
                .all();
    }

    // 详情读取同时限定用户和工作区，避免越权访问。
    public Mono<AgentProject> findOwned(UUID id, String ownerId, String workspaceId) {
        return databaseClient
                .sql(FIND_OWNED)
                .bind("id", id)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .map(AgentProjectStore::project)
                .one();
    }

    private static AgentProject project(Row row, RowMetadata metadata) {
        return new AgentProject(
                row.get("id", UUID.class),
                row.get("owner_id", String.class),
                row.get("workspace_id", String.class),
                row.get("name", String.class),
                row.get("description", String.class),
                assetIds(row.get("asset_ids_json", String.class)),
                row.get("status", String.class),
                instant(row.get("created_at", OffsetDateTime.class)),
                instant(row.get("updated_at", OffsetDateTime.class)));
    }

    private static String assetIdsJson(List<UUID> assetIds) {
        return JsonUtils.objectToJson(assetIds == null ? List.of() : assetIds);
    }

    private static List<UUID> assetIds(String json) {
        return json == null || json.isBlank() ? List.of() : JsonUtils.jsonToObject(json, ASSET_IDS);
    }

    private static DatabaseClient.GenericExecuteSpec bindNullable(
            DatabaseClient.GenericExecuteSpec spec, String name, Object value, Class<?> type) {
        return value == null ? spec.bindNull(name, type) : spec.bind(name, value);
    }

    private static OffsetDateTime offset(Instant value) {
        return value == null ? null : OffsetDateTime.ofInstant(value, ZoneOffset.UTC);
    }

    private static Instant instant(OffsetDateTime value) {
        return value == null ? null : value.toInstant();
    }
}
