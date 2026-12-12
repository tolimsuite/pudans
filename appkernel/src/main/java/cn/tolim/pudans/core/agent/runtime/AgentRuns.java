package cn.tolim.pudans.core.agent.runtime;

import cn.tolim.pudans.contract.agent.AgentApproval;
import cn.tolim.pudans.contract.agent.AgentProject;
import cn.tolim.pudans.contract.agent.AgentRun;
import cn.tolim.pudans.contract.agent.dto.AgentApprovalDecisionRequest;
import cn.tolim.pudans.contract.agent.dto.AgentRunStartRequest;
import cn.tolim.pudans.contract.creation.Asset;
import cn.tolim.pudans.core.creation.archive.Assets;
import cn.tolim.pudans.infra.contract.utils.JsonUtils;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.agent.AgentApprovalEntity;
import cn.tolim.pudans.infra.r2dbc.agent.AgentApprovalRepository;
import cn.tolim.pudans.infra.r2dbc.agent.AgentMessageEntity;
import cn.tolim.pudans.infra.r2dbc.agent.AgentRunEntity;
import cn.tolim.pudans.infra.r2dbc.agent.AgentRunRepository;
import cn.tolim.pudans.infra.r2dbc.agent.AgentRuntimeStore;
import cn.tolim.pudans.infra.r2dbc.agent.AgentSessionEntity;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Slf4j
@Service
@RequiredArgsConstructor
public class AgentRuns {

    private static final String QUEUED = "queued";

    private static final String CANCELLED = "cancelled";

    private static final String FAILED = "failed";

    private final AgentRunRepository runs;

    private final AgentApprovalRepository approvals;

    private final AgentSessions sessions;

    private final Assets assets;

    private final AgentAttachments attachments;

    private final AgentCapabilities capabilities;

    private final AgentProjects projects;

    private final ObjectProvider<AgentRuntime> runtimes;

    private final AgentRunEvents events;

    private final AgentRuntimeStore records;

    private Clock clock = Clock.systemUTC();

    // 写入用户消息和排队运行，再交给配置的运行时执行。
    public Mono<AgentRun> start(
            RequestIdentity identity,
            Collection<String> roles,
            AgentRunStartRequest request) {
        if (request == null
                || request.sessionId() == null
                || !StringUtils.hasText(request.content())) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "agent-run-request-invalid",
                    "会话和消息内容不能为空。"));
        }
        var runtime = runtimes.getIfAvailable();
        if (runtime == null) {
            return Mono.error(runtimeMissing());
        }
        return resolveSkill(request.skillId())
                .flatMap(skill -> sessions.require(identity, request.sessionId()).flatMap(session -> {
                    var now = now();
                    var requestedAssetIds = request.assetIds() == null
                            ? List.<UUID>of()
                            : request.assetIds().stream().filter(Objects::nonNull).distinct().toList();
                    return Flux.fromIterable(requestedAssetIds)
                            .concatMap(assetId -> assets.require(identity, assetId))
                            .collectList()
                            .flatMap(resolved -> attachments
                                    .read(resolved)
                                    .flatMap(agentAttachments -> startRun(
                                            identity,
                                            roles,
                                            request,
                                            runtime,
                                            session,
                                            resolved,
                                            agentAttachments,
                                            skill.orElse(null),
                                            now)));
                }));
    }

    // 未知技能直接拒绝，避免运行进入模型后才失败。
    private Mono<Optional<AgentSkill>> resolveSkill(String skillId) {
        if (!StringUtils.hasText(skillId)) {
            return Mono.just(Optional.empty());
        }
        var found = capabilities.find(skillId);
        return found.isPresent()
                ? Mono.just(found)
                : Mono.error(new ApiException(
                        HttpStatus.BAD_REQUEST, "agent-skill-unknown", "技能不存在或已停用。"));
    }

    // 附件提取完成后写入用户消息与排队运行，再交给运行时执行。
    private Mono<AgentRun> startRun(
            RequestIdentity identity,
            Collection<String> roles,
            AgentRunStartRequest request,
            AgentRuntime runtime,
            AgentSessionEntity session,
            List<Asset> resolved,
            List<AgentAttachment> agentAttachments,
            AgentSkill skill,
            OffsetDateTime now) {
        var assetIds = resolved.stream().map(Asset::id).toList();
        var toolIds = "work".equalsIgnoreCase(request.answerMode())
                ? (request.toolIds() == null ? List.<String>of() : request.toolIds())
                : List.<String>of();
        var message = AgentMessageEntity.userMessage(
                session.getId(),
                null,
                userContent(request.content().trim(), agentAttachments),
                assetIds,
                now);
        return records
                .insertMessage(message)
                .flatMap(saved -> {
                    var run = AgentRunEntity.queued(
                            session.getId(),
                            saved.getId(),
                            modelId(request, session),
                            request.answerMode(),
                            request.reasoning(),
                            toolIds,
                            now);
                    saved.setRunId(run.getId());
                    return records
                            .updateMessageRun(saved.getId(), run.getId())
                            .then(records.insertRun(run));
                })
                .flatMap(run -> sessions
                        .touch(identity, session.getId(), now.toInstant())
                        .then(events.publish(
                                run.getId(),
                                run.getSessionId(),
                                AgentRunEvents.RUN_QUEUED,
                                Map.of("status", QUEUED)))
                        .thenReturn(run))
                .flatMap(run -> projectContext(identity, session.getProjectId())
                        .flatMap(context -> runtime
                                .start(new AgentRunContext(
                                        run.getId(),
                                        run.getSessionId(),
                                        identity.ownerId(),
                                        identity.workspaceId(),
                                        run.getModelId(),
                                        run.getAnswerMode(),
                                        run.getReasoning(),
                                        toolIds,
                                        roles(roles),
                                        request.content().trim(),
                                        request.temperature(),
                                        request.maxOutputTokens(),
                                        context,
                                        agentAttachments,
                                        skill))
                                .onErrorResume(error -> markFailed(run, error))
                                .thenReturn(run.toContract())));
    }

    // 附件文本随用户消息保存，后续轮次仍可作为上下文回放。
    private static Map<String, Object> userContent(String text, List<AgentAttachment> attachments) {
        var content = new LinkedHashMap<String, Object>();
        content.put("type", "text");
        content.put("text", text);
        var stored = attachments.stream()
                .filter(attachment -> StringUtils.hasText(attachment.text()))
                .map(AgentRuns::attachmentContent)
                .toList();
        if (!stored.isEmpty()) {
            content.put("attachments", stored);
        }
        return content;
    }

    private static Map<String, Object> attachmentContent(AgentAttachment attachment) {
        var value = new LinkedHashMap<String, Object>();
        value.put("name", attachment.name());
        value.put("kind", attachment.kind());
        value.put("text", attachment.text());
        return value;
    }

    // 按归属读取运行状态。
    public Mono<AgentRun> status(RequestIdentity identity, UUID runId) {
        return require(identity, runId).map(AgentRunEntity::toContract).map(AgentRunFailures::sanitize);
    }

    // 请求取消运行，渠道受理前直接终止并保留取消标记。
    public Mono<AgentRun> cancel(
            RequestIdentity identity, Collection<String> roles, UUID runId) {
        return require(identity, runId).flatMap(run -> {
            if (terminal(run.getStatus())) {
                return Mono.error(new ApiException(
                        HttpStatus.CONFLICT, "agent-run-terminal", "运行已经结束，不能取消。"));
            }
            run.setCancelRequested(true);
            var cancelledBeforeProvider = !run.isProviderRequestSent();
            if (cancelledBeforeProvider) {
                run.setStatus(CANCELLED);
                run.setFinishedAt(now());
            }
            return records.updateRun(run).flatMap(saved -> {
                var runtime = runtimes.getIfAvailable();
                if (runtime == null) {
                    return cancelledBeforeProvider
                            ? publishCancelled(saved)
                            : Mono.just(saved.toContract());
                }
                var context = context(saved, identity, roles);
                return runtime.cancel(context)
                        .flatMap(active -> active
                                ? runs.findById(saved.getId()).map(AgentRunEntity::toContract)
                                : cancelledBeforeProvider
                                        ? publishCancelled(saved)
                                        : Mono.just(saved.toContract()));
            });
        });
    }

    // 对待处理审批写入当前用户的决定。
    public Mono<AgentApproval> decide(
            RequestIdentity identity,
            Collection<String> roles,
            UUID runId,
            UUID approvalId,
            AgentApprovalDecisionRequest request) {
        if (request == null || !StringUtils.hasText(request.decision())) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "agent-approval-decision-required", "审批决定不能为空。"));
        }
        var decision = request.decision().trim().toLowerCase();
        if (!decision.equals("approve") && !decision.equals("reject")) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "agent-approval-decision-invalid", "审批决定必须为 approve 或 reject。"));
        }
        var runtime = runtimes.getIfAvailable();
        if (runtime == null) {
            return Mono.error(runtimeMissing());
        }
        return require(identity, runId).flatMap(run -> approvals
                .findByIdAndRunId(approvalId, runId)
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.NOT_FOUND, "agent-approval-not-found", "审批请求不存在。")))
                .flatMap(approval -> {
                    if (terminal(run.getStatus())) {
                        return Mono.error(new ApiException(
                                HttpStatus.CONFLICT, "agent-run-terminal", "运行已经结束，不能处理审批。"));
                    }
                    if (!"pending".equals(approval.getStatus())) {
                        return Mono.error(new ApiException(
                                HttpStatus.CONFLICT, "agent-approval-decided", "审批请求已经处理。"));
                    }
                    var now = now();
                    if (approval.getExpiresAt() != null && !approval.getExpiresAt().isAfter(now)) {
                        approval.setStatus("expired");
                        return records.updateApproval(approval).flatMap(expired -> Mono.error(new ApiException(
                                HttpStatus.CONFLICT, "agent-approval-expired", "审批请求已经过期。")));
                    }
                    var approved = decision.equals("approve");
                    var context = context(run, identity, roles);
                    return runtime
                            .resume(context, approvalId, approved)
                            .switchIfEmpty(Mono.just(false))
                            .flatMap(resumed -> {
                                if (!resumed) {
                                    return Mono.error(new ApiException(
                                            HttpStatus.CONFLICT,
                                            "agent-approval-resume-unavailable",
                                            "当前实例没有该审批对应的 Agent 暂停状态。"));
                                }
                                approval.setStatus(approved ? "approved" : "rejected");
                                approval.setDecidedBy(identity.ownerId());
                                approval.setDecidedAt(now);
                                approval.setDecisionJson(JsonUtils.objectToJson(Map.of(
                                        "decision", decision,
                                        "details", request.details() == null
                                                ? Map.of()
                                                : request.details())));
                                return records
                                        .updateApproval(approval)
                                        .map(AgentApprovalEntity::toContract)
                                        .onErrorResume(error -> runtime
                                                .cancel(context)
                                                .onErrorResume(cancelError -> {
                                                    log.warn(
                                                            "审批状态写入失败且无法取消运行：run={} approval={}",
                                                            runId,
                                                            approvalId,
                                                            cancelError);
                                                    return Mono.empty();
                                                })
                                                .then(Mono.error(error)));
                            });
                }));
    }

    // 读取运行并校验所属会话归属。
    private Mono<AgentRunEntity> require(RequestIdentity identity, UUID runId) {
        return runs
                .findById(runId)
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.NOT_FOUND, "agent-run-not-found", "Agent 运行不存在。")))
                .flatMap(run -> sessions
                        .require(identity, run.getSessionId())
                        .thenReturn(run));
    }

    // 优先使用会话默认模型。
    private static UUID modelId(AgentRunStartRequest request, AgentSessionEntity session) {
        return request.modelId() == null ? session.getDefaultModelId() : request.modelId();
    }

    private static AgentRunContext context(
            AgentRunEntity run, RequestIdentity identity, Collection<String> roles) {
        return new AgentRunContext(
                run.getId(),
                run.getSessionId(),
                identity.ownerId(),
                identity.workspaceId(),
                run.getModelId(),
                run.getAnswerMode(),
                run.getReasoning(),
                List.of(),
                roles(roles),
                null,
                null,
                null,
                "",
                List.of(),
                null);
    }

    // 会话绑定项目时，把项目名称、描述与资料清单注入运行上下文。
    private Mono<String> projectContext(RequestIdentity identity, UUID projectId) {
        if (projectId == null) {
            return Mono.just("");
        }
        return projects
                .require(identity, projectId)
                .flatMap(project -> projectAssetNames(identity, project.assetIds())
                        .map(names -> renderProjectContext(project, names)))
                .defaultIfEmpty("")
                .onErrorResume(error -> {
                    log.warn("项目上下文读取失败，按无项目继续：project={}", projectId, error);
                    return Mono.just("");
                });
    }

    // 项目资料只取可见资产的展示名，读取失败的资产跳过。
    private Mono<List<String>> projectAssetNames(RequestIdentity identity, List<UUID> assetIds) {
        return Flux.fromIterable(assetIds)
                .concatMap(assetId -> assets
                        .require(identity, assetId)
                        .map(asset -> StringUtils.hasText(asset.name()) ? asset.name().trim() : "未命名资料")
                        .onErrorResume(error -> Mono.empty()))
                .collectList();
    }

    private static String renderProjectContext(AgentProject project, List<String> assetNames) {
        var text = new StringBuilder("当前会话绑定了项目「" + project.name() + "」。");
        if (StringUtils.hasText(project.description())) {
            text.append("\n项目描述：").append(project.description().trim());
        }
        if (!assetNames.isEmpty()) {
            text.append("\n项目资料：").append(String.join("、", assetNames));
        }
        return text.toString();
    }

    // 运行启动失败时保存稳定错误状态。
    private Mono<Void> markFailed(AgentRunEntity run, Throwable error) {
        var failure = AgentRunFailures.from(error);
        log.error(
                "Agent 运行启动失败：run={} code={} providerRequestId={}",
                run.getId(),
                failure.code(),
                failure.requestId() == null ? "-" : failure.requestId(),
                error);
        return runs.findById(run.getId())
                .defaultIfEmpty(run)
                .flatMap(current -> {
                    if (terminal(current.getStatus())) {
                        return Mono.empty();
                    }
                    current.setStatus(FAILED);
                    current.setErrorCode(failure.code());
                    current.setErrorMessage(failure.message());
                    current.setFinishedAt(now());
                    var data = new LinkedHashMap<String, Object>();
                    data.put("status", FAILED);
                    data.put("errorCode", failure.code());
                    data.put("errorMessage", current.getErrorMessage());
                    return records
                            .updateRun(current)
                            .then(events.publish(
                                    current.getId(),
                                    current.getSessionId(),
                                    AgentRunEvents.RUN_FAILED,
                                    data));
                })
                .then();
    }

    private Mono<AgentRun> publishCancelled(AgentRunEntity run) {
        return events
                .publish(
                        run.getId(),
                        run.getSessionId(),
                        AgentRunEvents.RUN_CANCELLED,
                        Map.of("status", CANCELLED, "reason", "cancel-requested"))
                .thenReturn(run.toContract());
    }

    // 已结束状态不再接受取消。
    private static boolean terminal(String status) {
        return "completed".equals(status)
                || FAILED.equals(status)
                || CANCELLED.equals(status);
    }

    private static ApiException runtimeMissing() {
        return new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "agent-runtime-not-configured",
                "Agent 运行时尚未配置。");
    }

    private static Set<String> roles(Collection<String> roles) {
        return roles == null ? Set.of() : Set.copyOf(roles);
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }
}
