package cn.tolim.pudans.core.agent.sandbox;

import cn.tolim.pudans.contract.agent.Sandbox;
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
public class SandboxAudit {

    private final AuditLog auditLog;

    // 沙箱操作复用请求审计链路，不记录命令正文和输出。
    public Mono<Void> record(
            ServerRequest request,
            String operation,
            Sandbox sandbox,
            boolean success,
            Map<String, Object> extra) {
        var context = new LinkedHashMap<String, Object>();
        if (extra != null) {
            context.putAll(extra);
        }
        context.putAll(baseContext(sandbox));
        return auditLog
                .recordChild(
                        request.exchange(),
                        null,
                        operation,
                        "Sandbox",
                        sandbox.id().toString(),
                        success ? "SUCCESS" : "FAILURE",
                        context,
                        null)
                .doOnError(error -> log.warn("记录沙箱审计失败：{}", error.getMessage()));
    }

    // 后台到期销毁没有请求上下文，以沙箱标识和归属作为追踪来源。
    public void expired(Sandbox sandbox) {
        try {
            var record = auditLog.newRecord(
                    sandbox.id().toString(), sandbox.ownerId(), "EXPIRE_SANDBOX");
            record.setResourceType("Sandbox");
            record.setResourceName(sandbox.id().toString());
            record.setResult("SUCCESS");
            var context = baseContext(sandbox);
            if (sandbox.expiresAt() != null) {
                context.put("expiresAt", sandbox.expiresAt());
            }
            record.setContext(context);
            auditLog.record(record);
        } catch (RuntimeException error) {
            log.warn("记录沙箱到期审计失败：{}", error.getMessage());
            throw error;
        }
    }

    // 失败请求仍记录资源标识和稳定错误码。
    public Mono<Void> failure(
            ServerRequest request,
            String operation,
            String sandboxId,
            String errorCode) {
        var context = new LinkedHashMap<String, Object>();
        context.put("sandboxId", sandboxId);
        context.put("errorCode", errorCode);
        return auditLog
                .recordChild(
                        request.exchange(),
                        null,
                        operation,
                        "Sandbox",
                        sandboxId,
                        "FAILURE",
                        context,
                        null)
                .doOnError(error -> log.warn("记录沙箱失败审计失败：{}", error.getMessage()));
    }

    // 请求内审计与后台到期审计共用资源身份字段。
    private static LinkedHashMap<String, Object> baseContext(Sandbox sandbox) {
        var context = new LinkedHashMap<String, Object>();
        context.put("sandboxId", sandbox.id());
        context.put("status", sandbox.status().getCode());
        context.put("provider", sandbox.provider());
        context.put("agentSessionId", sandbox.agentSessionId());
        if (sandbox.runId() != null) {
            context.put("runId", sandbox.runId());
        }
        return context;
    }
}
