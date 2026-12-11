package cn.tolim.pudans.infra.r2dbc.agent;

import io.r2dbc.spi.Row;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.stereotype.Repository;
import reactor.core.publisher.Mono;

@Repository
@RequiredArgsConstructor
public class AgentRuntimeStore {

    private static final String INSERT_SESSION = """
            INSERT INTO agent_sessions (
                id, owner_id, workspace_id, title, profile, default_model_id, project_id,
                status, pinned_at, last_message_at, created_at, updated_at)
            VALUES (
                :id, :ownerId, :workspaceId, :title, :profile, :defaultModelId, :projectId,
                :status, :pinnedAt, :lastMessageAt, :createdAt, :updatedAt)
            """;

    private static final String INSERT_MESSAGE = """
            INSERT INTO agent_messages (
                id, session_id, run_id, role, content_jsonb, asset_ids_jsonb,
                tool_calls_jsonb, usage_jsonb, created_at)
            VALUES (
                :id, :sessionId, :runId, :role, CAST(:content AS jsonb),
                CAST(:assetIds AS jsonb), CAST(:toolCalls AS jsonb), CAST(:usage AS jsonb),
                :createdAt)
            """;

    private static final String INSERT_RUN = """
            INSERT INTO agent_runs (
                id, session_id, input_message_id, output_message_id, status, model_id,
                answer_mode, reasoning, tool_ids_jsonb, quota_reservation_id,
                provider_request_sent, cancel_requested, error_code, error_message,
                created_at, started_at, finished_at)
            VALUES (
                :id, :sessionId, :inputMessageId, :outputMessageId, :status, :modelId,
                :answerMode, :reasoning, CAST(:toolIds AS jsonb), :quotaReservationId,
                :providerRequestSent, :cancelRequested, :errorCode, :errorMessage,
                :createdAt, :startedAt, :finishedAt)
            """;

    private static final String INSERT_APPROVAL = """
            INSERT INTO agent_approvals (
                id, run_id, tool_call_id, status, request_jsonb, decision_jsonb,
                decided_by, decided_at, expires_at)
            VALUES (
                :id, :runId, :toolCallId, :status, CAST(:requestJson AS jsonb),
                CAST(:decisionJson AS jsonb), :decidedBy, :decidedAt, :expiresAt)
            """;

    private static final String INSERT_TOOL_CALL = """
            INSERT INTO agent_tool_calls (
                id, run_id, session_id, owner_id, workspace_id, tool_name, mcp,
                status, idempotency_key, started_at, finished_at)
            VALUES (
                :id, :runId, :sessionId, :ownerId, :workspaceId, :toolName, :mcp,
                :status, :idempotencyKey, :startedAt, :finishedAt)
            """;

    private static final String UPDATE_MESSAGE_RUN = """
            UPDATE agent_messages
            SET run_id = :runId
            WHERE id = :id
            """;

    private static final String DELETE_MESSAGE = """
            DELETE FROM agent_messages WHERE id = :id AND session_id = :sessionId
            """;

    private static final String UPDATE_RUN = """
            UPDATE agent_runs SET
                status = :status,
                output_message_id = :outputMessageId,
                quota_reservation_id = :quotaReservationId,
                provider_request_sent = :providerRequestSent,
                cancel_requested = :cancelRequested,
                error_code = :errorCode,
                error_message = :errorMessage,
                started_at = :startedAt,
                finished_at = :finishedAt
            WHERE id = :id
            """;

    private static final String UPDATE_APPROVAL = """
            UPDATE agent_approvals SET
                status = :status,
                decision_jsonb = CAST(:decisionJson AS jsonb),
                decided_by = :decidedBy,
                decided_at = :decidedAt
            WHERE id = :id
            """;

    private static final String TOKEN_USAGE = """
            SELECT
                COALESCE(SUM((m.usage_jsonb ->> 'inputTokens')::bigint), 0)::bigint AS input_tokens,
                COALESCE(SUM((m.usage_jsonb ->> 'outputTokens')::bigint), 0)::bigint AS output_tokens,
                COALESCE(SUM((m.usage_jsonb ->> 'totalTokens')::bigint), 0)::bigint AS total_tokens
              FROM agent_messages m
              JOIN agent_sessions s ON s.id = m.session_id
             WHERE m.role = 'assistant'
               AND m.usage_jsonb ? 'totalTokens'
               AND s.owner_id = :ownerId
               AND s.workspace_id = :workspaceId
            """;

    private static final String TOKEN_USAGE_ALL = """
            SELECT
                COALESCE(SUM((m.usage_jsonb ->> 'inputTokens')::bigint), 0)::bigint AS input_tokens,
                COALESCE(SUM((m.usage_jsonb ->> 'outputTokens')::bigint), 0)::bigint AS output_tokens,
                COALESCE(SUM((m.usage_jsonb ->> 'totalTokens')::bigint), 0)::bigint AS total_tokens
              FROM agent_messages m
             WHERE m.role = 'assistant'
               AND m.usage_jsonb ? 'totalTokens'
            """;

    private static final String LATEST_ACTIVITY_STATUSES = """
            SELECT DISTINCT ON (session_id) session_id, status
            FROM (
                SELECT session_id, status, created_at
                FROM agent_runs
                WHERE session_id IN (:sessionIds)
                UNION ALL
                SELECT session_id, status, created_at
                FROM generation_tasks
                WHERE session_id IN (:sessionIds)
            ) latest_activity
            ORDER BY session_id, created_at DESC
            """;

    private final DatabaseClient databaseClient;

    // 新建会话显式插入，避免预生成 UUID 被 save 当成更新。
    public Mono<AgentSessionEntity> insertSession(AgentSessionEntity entity) {
        var spec = databaseClient
                .sql(INSERT_SESSION)
                .bind("id", entity.getId())
                .bind("ownerId", entity.getOwnerId())
                .bind("workspaceId", entity.getWorkspaceId());
        spec = bindNullable(spec, "title", entity.getTitle(), String.class);
        spec = bindNullable(spec, "profile", entity.getProfile(), String.class);
        spec = bindNullable(spec, "defaultModelId", entity.getDefaultModelId(), UUID.class);
        spec = bindNullable(spec, "projectId", entity.getProjectId(), UUID.class);
        spec = bindNullable(spec, "pinnedAt", entity.getPinnedAt(), OffsetDateTime.class);
        spec = bindNullable(spec, "lastMessageAt", entity.getLastMessageAt(), OffsetDateTime.class);
        return spec.bind("status", entity.getStatus())
                .bind("createdAt", entity.getCreatedAt())
                .bind("updatedAt", entity.getUpdatedAt())
                .then()
                .thenReturn(entity);
    }

    // 消息内容按 JSONB 写入，保持与读取列一致。
    public Mono<AgentMessageEntity> insertMessage(AgentMessageEntity entity) {
        var spec = databaseClient
                .sql(INSERT_MESSAGE)
                .bind("id", entity.getId())
                .bind("sessionId", entity.getSessionId());
        spec = bindNullable(spec, "runId", entity.getRunId(), UUID.class);
        return spec.bind("role", entity.getRole())
                .bind("content", entity.getContentJson())
                .bind("assetIds", entity.getAssetIdsJson())
                .bind("toolCalls", entity.getToolCallsJson())
                .bind("usage", entity.getUsageJson())
                .bind("createdAt", entity.getCreatedAt())
                .then()
                .thenReturn(entity);
    }

    // 运行记录在创建时一次性写入外键与执行状态。
    public Mono<AgentRunEntity> insertRun(AgentRunEntity entity) {
        var spec = databaseClient
                .sql(INSERT_RUN)
                .bind("id", entity.getId())
                .bind("sessionId", entity.getSessionId());
        spec = bindNullable(spec, "inputMessageId", entity.getInputMessageId(), UUID.class);
        spec = bindNullable(spec, "outputMessageId", entity.getOutputMessageId(), UUID.class);
        spec = spec.bind("status", entity.getStatus());
        spec = bindNullable(spec, "modelId", entity.getModelId(), UUID.class);
        spec = bindNullable(spec, "answerMode", entity.getAnswerMode(), String.class);
        spec = bindNullable(spec, "reasoning", entity.getReasoning(), String.class);
        spec = spec.bind("toolIds", entity.getToolIdsJson());
        spec = bindNullable(spec, "quotaReservationId", entity.getQuotaReservationId(), UUID.class);
        spec = spec.bind("providerRequestSent", entity.isProviderRequestSent())
                .bind("cancelRequested", entity.isCancelRequested());
        spec = bindNullable(spec, "errorCode", entity.getErrorCode(), String.class);
        spec = bindNullable(spec, "errorMessage", entity.getErrorMessage(), String.class);
        spec = spec.bind("createdAt", entity.getCreatedAt());
        spec = bindNullable(spec, "startedAt", entity.getStartedAt(), OffsetDateTime.class);
        spec = bindNullable(spec, "finishedAt", entity.getFinishedAt(), OffsetDateTime.class);
        return spec.then().thenReturn(entity);
    }

    // 审批请求只在首次创建时插入，后续决定仍通过更新写入。
    public Mono<AgentApprovalEntity> insertApproval(AgentApprovalEntity entity) {
        var spec = databaseClient
                .sql(INSERT_APPROVAL)
                .bind("id", entity.getId())
                .bind("runId", entity.getRunId());
        spec = bindNullable(spec, "toolCallId", entity.getToolCallId(), UUID.class);
        spec = spec.bind("status", entity.getStatus())
                .bind("requestJson", entity.getRequestJson());
        spec = bindNullable(spec, "decisionJson", entity.getDecisionJson(), String.class);
        spec = bindNullable(spec, "decidedBy", entity.getDecidedBy(), String.class);
        spec = bindNullable(spec, "decidedAt", entity.getDecidedAt(), OffsetDateTime.class);
        return spec.bind("expiresAt", entity.getExpiresAt())
                .then()
                .thenReturn(entity);
    }

    // 工具调用首次出现时插入，结束时沿用更新路径。
    public Mono<AgentToolCallEntity> insertToolCall(AgentToolCallEntity entity) {
        var spec = databaseClient
                .sql(INSERT_TOOL_CALL)
                .bind("id", entity.getId())
                .bind("runId", entity.getRunId())
                .bind("sessionId", entity.getSessionId())
                .bind("ownerId", entity.getOwnerId())
                .bind("workspaceId", entity.getWorkspaceId())
                .bind("toolName", entity.getToolName())
                .bind("mcp", entity.isMcp())
                .bind("status", entity.getStatus())
                .bind("idempotencyKey", entity.getIdempotencyKey());
        spec = bindNullable(spec, "startedAt", entity.getStartedAt(), OffsetDateTime.class);
        spec = bindNullable(spec, "finishedAt", entity.getFinishedAt(), OffsetDateTime.class);
        return spec.then().thenReturn(entity);
    }

    // 补写消息运行归属，避免通用 save 把 JSONB 当普通字符串绑定。
    public Mono<Void> updateMessageRun(UUID messageId, UUID runId) {
        return databaseClient
                .sql(UPDATE_MESSAGE_RUN)
                .bind("runId", runId)
                .bind("id", messageId)
                .then();
    }

    // 删除归属会话内的单条消息并返回是否命中。
    public Mono<Boolean> deleteMessage(UUID messageId, UUID sessionId) {
        return databaseClient
                .sql(DELETE_MESSAGE)
                .bind("id", messageId)
                .bind("sessionId", sessionId)
                .fetch()
                .rowsUpdated()
                .map(count -> count > 0);
    }

    // 运行状态更新使用显式 SQL，避免 JSONB 列参与无关更新。
    public Mono<AgentRunEntity> updateRun(AgentRunEntity entity) {
        var spec = databaseClient
                .sql(UPDATE_RUN)
                .bind("id", entity.getId())
                .bind("status", entity.getStatus());
        spec = bindNullable(spec, "outputMessageId", entity.getOutputMessageId(), UUID.class);
        spec = bindNullable(spec, "quotaReservationId", entity.getQuotaReservationId(), UUID.class);
        spec = spec.bind("providerRequestSent", entity.isProviderRequestSent())
                .bind("cancelRequested", entity.isCancelRequested());
        spec = bindNullable(spec, "errorCode", entity.getErrorCode(), String.class);
        spec = bindNullable(spec, "errorMessage", entity.getErrorMessage(), String.class);
        spec = bindNullable(spec, "startedAt", entity.getStartedAt(), OffsetDateTime.class);
        spec = bindNullable(spec, "finishedAt", entity.getFinishedAt(), OffsetDateTime.class);
        return spec.then().thenReturn(entity);
    }

    // 审批决定只更新决策字段，JSONB 通过显式转换写入。
    public Mono<AgentApprovalEntity> updateApproval(AgentApprovalEntity entity) {
        var spec = databaseClient
                .sql(UPDATE_APPROVAL)
                .bind("id", entity.getId())
                .bind("status", entity.getStatus());
        spec = bindNullable(spec, "decisionJson", entity.getDecisionJson(), String.class);
        spec = bindNullable(spec, "decidedBy", entity.getDecidedBy(), String.class);
        spec = bindNullable(spec, "decidedAt", entity.getDecidedAt(), OffsetDateTime.class);
        return spec.then().thenReturn(entity);
    }

    // 汇总当前身份在工作区内助手消息的真实 Token 用量。
    public Mono<TokenUsage> tokenUsage(String ownerId, String workspaceId) {
        return databaseClient
                .sql(TOKEN_USAGE)
                .bind("ownerId", ownerId)
                .bind("workspaceId", workspaceId)
                .map((row, metadata) -> mapTokenUsage(row))
                .one();
    }

    // 汇总全平台助手消息的真实 Token 用量。
    public Mono<TokenUsage> tokenUsageAll() {
        return databaseClient
                .sql(TOKEN_USAGE_ALL)
                .map((row, metadata) -> mapTokenUsage(row))
                .one();
    }

    // 批量读取每个会话最新一次运行或生成任务的状态。
    public Mono<Map<UUID, String>> latestActivityStatuses(Collection<UUID> sessionIds) {
        if (sessionIds.isEmpty()) {
            return Mono.just(Map.of());
        }
        return databaseClient
                .sql(LATEST_ACTIVITY_STATUSES)
                .bind("sessionIds", sessionIds)
                .map((row, metadata) -> Map.entry(
                        row.get("session_id", UUID.class), row.get("status", String.class)))
                .all()
                .collectMap(Map.Entry::getKey, Map.Entry::getValue);
    }

    private static TokenUsage mapTokenUsage(Row row) {
        return new TokenUsage(
                row.get("input_tokens", Long.class),
                row.get("output_tokens", Long.class),
                row.get("total_tokens", Long.class));
    }

    // 空值按列类型绑定，避免 PostgreSQL 推断参数类型失败。
    private static DatabaseClient.GenericExecuteSpec bindNullable(
            DatabaseClient.GenericExecuteSpec spec, String name, Object value, Class<?> type) {
        return value == null ? spec.bindNull(name, type) : spec.bind(name, value);
    }

    public record TokenUsage(long inputTokens, long outputTokens, long totalTokens) {}
}
