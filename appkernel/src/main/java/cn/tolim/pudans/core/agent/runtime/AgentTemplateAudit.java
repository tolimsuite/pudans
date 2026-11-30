package cn.tolim.pudans.core.agent.runtime;

import cn.tolim.pudans.contract.agent.AgentTemplate;
import cn.tolim.pudans.contract.agent.dto.AgentTemplateReuseDraft;
import cn.tolim.pudans.core.audit.AuditLog;
import java.util.LinkedHashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.server.ServerRequest;
import reactor.core.publisher.Mono;

@Slf4j
@Component
@RequiredArgsConstructor
public class AgentTemplateAudit {

    private final AuditLog auditLog;

    // 模板创建写入安全元数据，不记录提示词或代码正文。
    public Mono<Void> created(ServerRequest request, AgentTemplate template) {
        return record(request, "CREATE_AGENT_TEMPLATE", template, null);
    }

    // 模板更新记录版本和可见性变化。
    public Mono<Void> updated(ServerRequest request, AgentTemplate template) {
        return record(request, "UPDATE_AGENT_TEMPLATE", template, null);
    }

    // 模板归档记录状态变化。
    public Mono<Void> archived(ServerRequest request, AgentTemplate template) {
        return record(request, "ARCHIVE_AGENT_TEMPLATE", template, null);
    }

    // 模板复用只记录来源与免费计费策略。
    public Mono<Void> reused(ServerRequest request, AgentTemplateReuseDraft draft) {
        var template = new AgentTemplate(
                draft.sourceTemplateId(),
                draft.ownerId(),
                draft.workspaceId(),
                draft.name(),
                draft.description(),
                draft.kind(),
                null,
                null,
                Map.of(),
                draft.environmentType(),
                draft.sourceRunId(),
                draft.visibility(),
                AgentTemplate.STATUS_ACTIVE,
                draft.sourceVersion(),
                draft.billingMode(),
                draft.internalCost(),
                null,
                draft.reusedAt());
        return record(request, "REUSE_AGENT_TEMPLATE", template, draft.reusedAt());
    }

    // 模板审计只记录标识、版本与可见性。
    private Mono<Void> record(
            ServerRequest request,
            String operation,
            AgentTemplate template,
            java.time.Instant reusedAt) {
        var context = new LinkedHashMap<String, Object>();
        context.put("templateId", template.id());
        context.put("workspaceId", template.workspaceId());
        context.put("kind", template.kind());
        context.put("status", template.status());
        context.put("visibility", template.visibility());
        context.put("version", template.version());
        context.put("billingMode", template.billingMode());
        context.put("internalCost", template.internalCost());
        if (template.sourceRunId() != null) {
            context.put("sourceRunId", template.sourceRunId());
        }
        if (reusedAt != null) {
            context.put("reusedAt", reusedAt);
        }
        return auditLog
                .recordChild(
                        request.exchange(),
                        null,
                        operation,
                        "AgentTemplate",
                        template.id().toString(),
                        "SUCCESS",
                        context,
                        null)
                .onErrorResume(error -> {
                    log.warn("记录模板审计失败：{}", error.getMessage());
                    return Mono.empty();
                });
    }
}
