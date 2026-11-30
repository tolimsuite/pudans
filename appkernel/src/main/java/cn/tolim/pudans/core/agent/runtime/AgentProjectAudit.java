package cn.tolim.pudans.core.agent.runtime;

import cn.tolim.pudans.contract.agent.AgentProject;
import cn.tolim.pudans.core.audit.AuditLog;
import java.util.LinkedHashMap;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.server.ServerRequest;
import reactor.core.publisher.Mono;

@Slf4j
@Component
@RequiredArgsConstructor
public class AgentProjectAudit {

    private final AuditLog auditLog;

    // 项目创建纳入统一审计，失败不阻断已完成的创建结果。
    public Mono<Void> created(ServerRequest request, AgentProject project) {
        var context = new LinkedHashMap<String, Object>();
        context.put("projectId", project.id());
        context.put("name", project.name());
        context.put("workspaceId", project.workspaceId());
        return auditLog
                .recordChild(
                        request.exchange(),
                        null,
                        "CREATE_AGENT_PROJECT",
                        "AgentProject",
                        project.id().toString(),
                        "SUCCESS",
                        context,
                        null)
                .onErrorResume(error -> {
                    log.warn("记录项目审计失败：{}", error.getMessage());
                    return Mono.empty();
                });
    }
}
