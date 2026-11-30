package cn.tolim.pudans.core.agent.sandbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.Sandbox;
import cn.tolim.pudans.contract.audit.AuditRecord;
import cn.tolim.pudans.core.audit.AuditLog;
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
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class SandboxAuditTest {

    @Mock
    AuditLog auditLog;

    @Mock
    ServerRequest request;

    @Mock
    ServerWebExchange exchange;

    private SandboxAudit audits;

    @BeforeEach
    void setUp() {
        audits = new SandboxAudit(auditLog);
        lenient().when(request.exchange()).thenReturn(exchange);
        lenient()
                .when(auditLog.recordChild(any(), any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.empty());
    }

    @Test
    void recordCarriesOnlySandboxIdentityAndCallerExtras() {
        var sandbox = sandbox();

        audits.record(
                        request,
                        "EXEC_SANDBOX",
                        sandbox,
                        true,
                        Map.of("exitCode", 0, "bytes", 12L))
                .block();

        var context = captureContext("EXEC_SANDBOX", sandbox.id().toString(), "SUCCESS");
        assertThat(context)
                .containsEntry("sandboxId", sandbox.id())
                .containsEntry("status", Sandbox.Status.READY.getCode())
                .containsEntry("provider", "agentrun")
                .containsEntry("agentSessionId", sandbox.agentSessionId())
                .containsEntry("runId", sandbox.runId())
                .containsEntry("exitCode", 0)
                .containsEntry("bytes", 12L)
                .containsOnlyKeys(
                        "sandboxId",
                        "status",
                        "provider",
                        "agentSessionId",
                        "runId",
                        "exitCode",
                        "bytes");
    }

    @Test
    void recordMarksRejectedOperationsAsFailure() {
        var sandbox = sandbox();

        audits.record(request, "EXEC_SANDBOX", sandbox, false, null).block();

        var context = captureContext("EXEC_SANDBOX", sandbox.id().toString(), "FAILURE");
        assertThat(context)
                .containsEntry("sandboxId", sandbox.id())
                .doesNotContainKeys("command", "stdout", "stderr", "workspaceRoot", "errorMessage");
    }

    @Test
    void recordRefusesToLetExtrasOverrideSandboxIdentity() {
        var sandbox = sandbox();

        audits.record(
                        request,
                        "EXEC_SANDBOX",
                        sandbox,
                        true,
                        Map.of("sandboxId", "forged", "status", "FORGED", "errorCode", "none"))
                .block();

        var context = captureContext("EXEC_SANDBOX", sandbox.id().toString(), "SUCCESS");
        assertThat(context)
                .containsEntry("sandboxId", sandbox.id())
                .containsEntry("status", Sandbox.Status.READY.getCode())
                .containsEntry("errorCode", "none");
    }

    @Test
    void failureRecordCarriesStableErrorCodeOnly() {
        var sandboxId = UUID.randomUUID().toString();

        audits.failure(request, "STOP_SANDBOX", sandboxId, "sandbox-not-found").block();

        var context = captureContext("STOP_SANDBOX", sandboxId, "FAILURE");
        assertThat(context)
                .containsEntry("sandboxId", sandboxId)
                .containsEntry("errorCode", "sandbox-not-found")
                .containsOnlyKeys("sandboxId", "errorCode");
    }

    @Test
    void expiredRecordUsesOwnerAndExpiryTimestamp() {
        var sandbox = sandbox();
        var record = new AuditRecord();
        when(auditLog.newRecord(sandbox.id().toString(), sandbox.ownerId(), "EXPIRE_SANDBOX"))
                .thenAnswer(invocation -> {
                    record.setTraceId(invocation.getArgument(0));
                    record.setUid(invocation.getArgument(1));
                    record.setOperation(invocation.getArgument(2));
                    return record;
                });

        audits.expired(sandbox);

        verify(auditLog).record(record);
        assertThat(record.getTraceId()).isEqualTo(sandbox.id().toString());
        assertThat(record.getUid()).isEqualTo(sandbox.ownerId());
        assertThat(record.getOperation()).isEqualTo("EXPIRE_SANDBOX");
        assertThat(record.getResourceType()).isEqualTo("Sandbox");
        assertThat(record.getResourceName()).isEqualTo(sandbox.id().toString());
        assertThat(record.getResult()).isEqualTo("SUCCESS");
        assertThat(record.getContext())
                .containsEntry("sandboxId", sandbox.id())
                .containsEntry("status", Sandbox.Status.READY.getCode())
                .containsEntry("provider", "agentrun")
                .containsEntry("agentSessionId", sandbox.agentSessionId())
                .containsEntry("runId", sandbox.runId())
                .containsEntry("expiresAt", sandbox.expiresAt())
                .containsOnlyKeys(
                        "sandboxId",
                        "status",
                        "provider",
                        "agentSessionId",
                        "runId",
                        "expiresAt");
    }

    @Test
    void recordPropagatesAuditBackendFailure() {
        when(auditLog.recordChild(any(), any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.error(new IllegalStateException("audit unavailable")));

        StepVerifier.create(audits.record(request, "STOP_SANDBOX", sandbox(), true, null))
                .expectErrorSatisfies(
                        error -> assertThat(error).hasMessage("audit unavailable"))
                .verify();
    }

    @Test
    void failureRecordPropagatesAuditBackendFailure() {
        when(auditLog.recordChild(any(), any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(Mono.error(new IllegalStateException("audit unavailable")));

        StepVerifier.create(audits.failure(
                        request, "STOP_SANDBOX", UUID.randomUUID().toString(), "sandbox-busy"))
                .expectErrorSatisfies(
                        error -> assertThat(error).hasMessage("audit unavailable"))
                .verify();
    }

    @Test
    void expiredPropagatesAuditBackendFailure() {
        when(auditLog.newRecord(anyString(), anyString(), anyString()))
                .thenReturn(new AuditRecord());
        doThrow(new IllegalStateException("audit unavailable"))
                .when(auditLog)
                .record(any());

        assertThatThrownBy(() -> audits.expired(sandbox()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("audit unavailable");
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> captureContext(String operation, String resourceName, String result) {
        var captor = ArgumentCaptor.forClass(Map.class);
        verify(auditLog)
                .recordChild(
                        eq(exchange),
                        isNull(),
                        eq(operation),
                        eq("Sandbox"),
                        eq(resourceName),
                        eq(result),
                        captor.capture(),
                        isNull());
        return (Map<String, Object>) captor.getValue();
    }

    private static Sandbox sandbox() {
        return new Sandbox(
                UUID.randomUUID(),
                "alice",
                "workspace-a",
                UUID.randomUUID(),
                UUID.randomUUID(),
                "agentrun",
                "sandbox-template",
                "us-east-1",
                Sandbox.Status.READY,
                "/home/pudans/workspace",
                Instant.parse("2026-11-26T08:00:00Z"),
                Instant.parse("2026-11-25T08:00:00Z"),
                Instant.parse("2026-11-25T07:00:00Z"),
                Instant.parse("2026-11-25T07:00:05Z"),
                null,
                "sandbox-provider-error",
                "provider output that must not be audited");
    }
}
