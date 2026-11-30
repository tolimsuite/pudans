package cn.tolim.pudans.infra.r2dbc.agent;

import cn.tolim.pudans.contract.agent.AgentTemplate;
import cn.tolim.pudans.infra.contract.utils.JsonUtils;
import com.fasterxml.jackson.core.type.TypeReference;
import io.r2dbc.spi.Row;
import io.r2dbc.spi.RowMetadata;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collections;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.stereotype.Repository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Repository
@RequiredArgsConstructor
public class AgentTemplateStore {

    private static final TypeReference<Map<String, Object>> SETTINGS = new TypeReference<>() {};

    private static final String COLUMNS = """
            id, owner_id, workspace_id, name, description, kind, prompt, code,
            model_settings_jsonb::text AS model_settings_json,
            environment_type, source_run_id, visibility, status, version, billing_mode,
            internal_cost, created_at, updated_at
            """;

    private static final String SELECT = "SELECT " + COLUMNS + " FROM agent_templates ";

    private static final String INSERT = """
            INSERT INTO agent_templates (
                id, owner_id, workspace_id, name, description, kind, prompt, code,
                model_settings_jsonb, environment_type, source_run_id, visibility, status,
                version, billing_mode, internal_cost, created_at, updated_at)
            VALUES (
                :id, :ownerId, :workspaceId, :name, :description, :kind, :prompt, :code,
                CAST(:modelSettingsJson AS jsonb), :environmentType, :sourceRunId, :visibility,
                :status, :version, :billingMode, :internalCost, :createdAt, :updatedAt)
            RETURNING
            """ + COLUMNS;

    private static final String UPDATE = """
            UPDATE agent_templates
               SET name = :name,
                   description = :description,
                   kind = :kind,
                   prompt = :prompt,
                   code = :code,
                   model_settings_jsonb = CAST(:modelSettingsJson AS jsonb),
                   environment_type = :environmentType,
                   source_run_id = :sourceRunId,
                   visibility = :visibility,
                   version = version + 1,
                   updated_at = :updatedAt
             WHERE id = :id
               AND owner_id = :ownerId
               AND workspace_id = :workspaceId
               AND version = :expectedVersion
               AND status = 'active'
            RETURNING
            """ + COLUMNS;

    private static final String ARCHIVE = """
            UPDATE agent_templates
               SET status = 'archived',
                   version = version + 1,
                   updated_at = :now
             WHERE id = :id
               AND owner_id = :ownerId
               AND workspace_id = :workspaceId
               AND version = :expectedVersion
               AND status = 'active'
            RETURNING
            """ + COLUMNS;

    private final DatabaseClient databaseClient;

    // 仅取可用模板，归档记录不参与复用
    public Flux<AgentTemplate> listActive(
            String ownerId, String workspaceId, int limit) {
        return databaseClient
                .sql(SELECT + """
                        WHERE owner_id = :ownerId
                          AND workspace_id = :workspaceId
                          AND status = 'active'
                        ORDER BY updated_at DESC, id DESC
                        LIMIT :limit
                        """)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .bind("limit", limit)
                .map(AgentTemplateStore::template)
                .all();
    }

    // 归属查询同时限定工作区，避免跨租户读取
    public Mono<AgentTemplate> findOwned(
            UUID id, String ownerId, String workspaceId) {
        return databaseClient
                .sql(SELECT + """
                        WHERE id = :id
                          AND owner_id = :ownerId
                          AND workspace_id = :workspaceId
                        """)
                .bind("id", id)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .map(AgentTemplateStore::template)
                .one();
    }

    // 插入后回读整行，保证版本号等数据库字段一致
    public Mono<AgentTemplate> insert(AgentTemplate template) {
        var spec = databaseClient
                .sql(INSERT)
                .bind("id", template.id())
                .bind("ownerId", template.ownerId())
                .bind("workspaceId", template.workspaceId())
                .bind("name", template.name())
                .bind("kind", template.kind())
                .bind("modelSettingsJson", settingsJson(template.modelSettings()))
                .bind("visibility", template.visibility())
                .bind("status", template.status())
                .bind("version", template.version())
                .bind("billingMode", template.billingMode())
                .bind("internalCost", template.internalCost())
                .bind("createdAt", offset(template.createdAt()))
                .bind("updatedAt", offset(template.updatedAt()));
        spec = bindNullable(spec, "description", template.description(), String.class);
        spec = bindNullable(spec, "prompt", template.prompt(), String.class);
        spec = bindNullable(spec, "code", template.code(), String.class);
        spec = bindNullable(spec, "environmentType", template.environmentType(), String.class);
        spec = bindNullable(spec, "sourceRunId", template.sourceRunId(), UUID.class);
        return spec.map(AgentTemplateStore::template).one();
    }

    // 版本号不匹配即无结果，交给上层判定并发冲突
    public Mono<AgentTemplate> update(AgentTemplate template, int expectedVersion) {
        var spec = databaseClient
                .sql(UPDATE)
                .bind("id", template.id())
                .bind("ownerId", template.ownerId())
                .bind("workspaceId", template.workspaceId())
                .bind("name", template.name())
                .bind("kind", template.kind())
                .bind("modelSettingsJson", settingsJson(template.modelSettings()))
                .bind("visibility", template.visibility())
                .bind("updatedAt", offset(template.updatedAt()))
                .bind("expectedVersion", expectedVersion);
        spec = bindNullable(spec, "description", template.description(), String.class);
        spec = bindNullable(spec, "prompt", template.prompt(), String.class);
        spec = bindNullable(spec, "code", template.code(), String.class);
        spec = bindNullable(spec, "environmentType", template.environmentType(), String.class);
        spec = bindNullable(spec, "sourceRunId", template.sourceRunId(), UUID.class);
        return spec.map(AgentTemplateStore::template).one();
    }

    // 归档保留历史记录，供后续运行追溯
    public Mono<AgentTemplate> archive(
            UUID id,
            String ownerId,
            String workspaceId,
            int expectedVersion,
            Instant now) {
        return databaseClient
                .sql(ARCHIVE)
                .bind("id", id)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .bind("expectedVersion", expectedVersion)
                .bind("now", offset(now))
                .map(AgentTemplateStore::template)
                .one();
    }

    // 统计个人模板配额占用
    public Mono<Long> countActiveOwned(String ownerId, String workspaceId) {
        return count("""
                SELECT count(*) AS total
                  FROM agent_templates
                 WHERE owner_id = :ownerId
                   AND workspace_id = :workspaceId
                   AND status = 'active'
                """, ownerId, workspaceId);
    }

    // 统计工作区模板总量，用于容量展示
    public Mono<Long> countActiveInWorkspace(String workspaceId) {
        return databaseClient
                .sql("""
                        SELECT count(*) AS total
                          FROM agent_templates
                         WHERE workspace_id = :workspaceId
                           AND status = 'active'
                        """)
                .bind("workspaceId", workspaceId)
                .map((row, metadata) -> row.get("total", Long.class))
                .one()
                .defaultIfEmpty(0L);
    }

    // 按创建时间窗口统计，供运营看板增量口径
    public Mono<Long> countCreatedAfter(
            String ownerId, String workspaceId, Instant after) {
        return databaseClient
                .sql("""
                        SELECT count(*) AS total
                          FROM agent_templates
                         WHERE owner_id = :ownerId
                           AND workspace_id = :workspaceId
                           AND created_at >= :after
                        """)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .bind("after", offset(after))
                .map((row, metadata) -> row.get("total", Long.class))
                .one()
                .defaultIfEmpty(0L);
    }

    // 计数无结果时归零，避免空 Mono。
    private Mono<Long> count(String sql, String ownerId, String workspaceId) {
        return databaseClient
                .sql(sql)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .map((row, metadata) -> row.get("total", Long.class))
                .one()
                .defaultIfEmpty(0L);
    }

    // 行映射统一 JSON 与金额空值处理。
    private static AgentTemplate template(Row row, RowMetadata metadata) {
        var settingsJson = row.get("model_settings_json", String.class);
        var settings = settingsJson == null || settingsJson.isBlank()
                ? Map.<String, Object>of()
                : JsonUtils.jsonToObject(settingsJson, SETTINGS);
        var internalCost = row.get("internal_cost", BigDecimal.class);
        return new AgentTemplate(
                row.get("id", UUID.class),
                row.get("owner_id", String.class),
                row.get("workspace_id", String.class),
                row.get("name", String.class),
                row.get("description", String.class),
                row.get("kind", String.class),
                row.get("prompt", String.class),
                row.get("code", String.class),
                Collections.unmodifiableMap(settings),
                row.get("environment_type", String.class),
                row.get("source_run_id", UUID.class),
                row.get("visibility", String.class),
                row.get("status", String.class),
                intValue(row.get("version", Integer.class)),
                row.get("billing_mode", String.class),
                internalCost == null ? BigDecimal.ZERO : internalCost,
                instant(row.get("created_at", OffsetDateTime.class)),
                instant(row.get("updated_at", OffsetDateTime.class)));
    }

    // 空配置序列化为空对象，保证列类型稳定。
    private static String settingsJson(Map<String, Object> settings) {
        return JsonUtils.objectToJson(settings == null ? Map.of() : settings);
    }

    // 空值显式绑定类型，R2DBC 才能推断参数。
    private static <T> DatabaseClient.GenericExecuteSpec bindNullable(
            DatabaseClient.GenericExecuteSpec spec, String name, T value, Class<T> type) {
        return value == null ? spec.bindNull(name, type) : spec.bind(name, value);
    }

    // 写入统一转 UTC。
    private static OffsetDateTime offset(Instant value) {
        return value == null ? null : OffsetDateTime.ofInstant(value, ZoneOffset.UTC);
    }

    // 读取统一转瞬时值。
    private static Instant instant(OffsetDateTime value) {
        return value == null ? null : value.toInstant();
    }

    // 版本号空值按零处理。
    private static int intValue(Integer value) {
        return value == null ? 0 : value;
    }
}
