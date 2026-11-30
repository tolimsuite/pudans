package cn.tolim.pudans.core.agent.runtime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.AgentTemplate;
import cn.tolim.pudans.contract.agent.dto.AgentTemplateReuseDraft;
import cn.tolim.pudans.core.audit.AuditLog;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class AgentTemplateAuditTest {

    @Mock
    AuditLog auditLog;

    @Mock
    ServerRequest request;

    @Mock
    ServerWebExchange exchange;

    private AgentTemplateAudit audits;

    @BeforeEach
    void setUp() {
        audits = new AgentTemplateAudit(auditLog);
        when(request.exchange()).thenReturn(exchange);
        when(auditLog.recordChild(any(), any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.empty());
    }

    @Test
    void createAuditExcludesPromptAndCodeContent() {
        var template = template();

        audits.created(request, template).block();

        var context = captureContext("CREATE_AGENT_TEMPLATE", template.id());
        assertThat(context)
                .containsEntry("templateId", template.id())
                .containsEntry("workspaceId", "workspace-a")
                .containsEntry("kind", AgentTemplate.KIND_PROMPT)
                .containsEntry("status", AgentTemplate.STATUS_ACTIVE)
                .containsEntry("visibility", AgentTemplate.VISIBILITY_PRIVATE)
                .containsEntry("version", 1)
                .containsEntry("billingMode", AgentTemplate.BILLING_MODE_FREE)
                .containsEntry("internalCost", BigDecimal.ZERO)
                .doesNotContainKeys("prompt", "code", "name", "modelSettings");
    }

    @Test
    void reuseAuditRecordsTheFreeDraft() {
        var draft = reuseDraft();

        audits.reused(request, draft).block();

        var context = captureContext("REUSE_AGENT_TEMPLATE", draft.sourceTemplateId());
        assertThat(context)
                .containsEntry("templateId", draft.sourceTemplateId())
                .containsEntry("workspaceId", "workspace-a")
                .containsEntry("billingMode", AgentTemplate.BILLING_MODE_FREE)
                .containsEntry("internalCost", BigDecimal.ZERO)
                .containsEntry("reusedAt", draft.reusedAt())
                .doesNotContainKeys("prompt", "code", "name", "modelSettings");
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> captureContext(String operation, UUID templateId) {
        var captor = ArgumentCaptor.forClass(Map.class);
        verify(auditLog).recordChild(
                eq(exchange),
                isNull(),
                eq(operation),
                eq("AgentTemplate"),
                eq(templateId.toString()),
                eq("SUCCESS"),
                captor.capture(),
                isNull());
        return (Map<String, Object>) captor.getValue();
    }

    private static AgentTemplate template() {
        return new AgentTemplate(
                UUID.randomUUID(),
                "alice",
                "workspace-a",
                "Atlas",
                null,
                AgentTemplate.KIND_PROMPT,
                "private prompt",
                "private code",
                Map.of("model", "qwen"),
                null,
                null,
                AgentTemplate.VISIBILITY_PRIVATE,
                AgentTemplate.STATUS_ACTIVE,
                1,
                AgentTemplate.BILLING_MODE_FREE,
                BigDecimal.ZERO,
                Instant.now(),
                Instant.now());
    }

    private static AgentTemplateReuseDraft reuseDraft() {
        return new AgentTemplateReuseDraft(
                UUID.randomUUID(),
                "alice",
                "workspace-a",
                "Atlas",
                null,
                AgentTemplate.KIND_PROMPT,
                "private prompt",
                "private code",
                Map.of("model", "qwen"),
                null,
                null,
                AgentTemplate.VISIBILITY_PRIVATE,
                1,
                AgentTemplate.BILLING_MODE_FREE,
                BigDecimal.ZERO,
                Instant.now());
    }
}
