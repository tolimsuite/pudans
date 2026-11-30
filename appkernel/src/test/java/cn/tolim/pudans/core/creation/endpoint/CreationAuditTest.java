package cn.tolim.pudans.core.creation.endpoint;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.core.audit.AuditLog;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class CreationAuditTest {

    @Mock
    AuditLog auditLog;

    @Mock
    ServerRequest request;

    @Mock
    ServerWebExchange exchange;

    @Test
    void completesWhenTheAuditRecordIsAccepted() {
        when(request.exchange()).thenReturn(exchange);
        when(auditLog.recordChild(
                        any(), isNull(), eq("APPROVE_TEMPLATE"), eq("Template"), eq("template-id"), eq("SUCCESS"),
                        anyMap(), isNull()))
                .thenReturn(Mono.empty());

        var audit = new CreationAudit(auditLog);

        StepVerifier.create(audit.record(
                        request, "APPROVE_TEMPLATE", "Template", "template-id", Map.of("status", "approved")))
                .verifyComplete();
    }

    @Test
    void failsTheOperationWhenTheAuditRecordCannotBePrepared() {
        when(request.exchange()).thenReturn(exchange);
        when(auditLog.recordChild(
                        any(), isNull(), eq("APPROVE_TEMPLATE"), eq("Template"), eq("template-id"), eq("SUCCESS"),
                        anyMap(), isNull()))
                .thenReturn(Mono.error(new IllegalStateException("audit store unavailable")));

        var audit = new CreationAudit(auditLog);

        StepVerifier.create(audit.record(
                        request, "APPROVE_TEMPLATE", "Template", "template-id", Map.of("status", "approved")))
                .expectErrorSatisfies(error -> assertThat(error).hasMessage("audit store unavailable"))
                .verify();
    }
}
