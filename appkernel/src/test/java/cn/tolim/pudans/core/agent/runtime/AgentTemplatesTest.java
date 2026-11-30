package cn.tolim.pudans.core.agent.runtime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.AgentTemplate;
import cn.tolim.pudans.contract.agent.dto.AgentTemplatePage;
import cn.tolim.pudans.contract.agent.dto.AgentTemplateWriteRequest;
import cn.tolim.pudans.core.risk.RiskDecision;
import cn.tolim.pudans.core.risk.RiskGuard;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.agent.AgentRunEntity;
import cn.tolim.pudans.infra.r2dbc.agent.AgentRunRepository;
import cn.tolim.pudans.infra.r2dbc.agent.AgentTemplateStore;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class AgentTemplatesTest {

    private static final RequestIdentity OWNER = new RequestIdentity("alice", "workspace-a");

    private static final Instant NOW = Instant.parse("2026-11-27T08:00:00Z");

    @Mock
    AgentTemplateStore templates;

    @Mock
    AgentSessions sessions;

    @Mock
    AgentRunRepository runs;

    @Mock
    RiskGuard riskGuard;

    private AgentTemplates service;

    @BeforeEach
    void setUp() {
        service = new AgentTemplates(templates, sessions, runs, riskGuard);
        service.setClock(Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void createsAFreeTemplateOwnedByTheCurrentIdentity() {
        allowCreate();
        when(templates.insert(any())).thenAnswer(invocation -> Mono.just(invocation.getArgument(0)));

        var request = new AgentTemplateWriteRequest(
                "  Atlas  ",
                "  Notes  ",
                "prompt",
                "  Draw a cat  ",
                null,
                null,
                "java",
                null,
                "workspace",
                null);

        var result = service.create(OWNER, request).block();

        assertThat(result).isNotNull();
        assertThat(result.ownerId()).isEqualTo("alice");
        assertThat(result.workspaceId()).isEqualTo("workspace-a");
        assertThat(result.name()).isEqualTo("Atlas");
        assertThat(result.description()).isEqualTo("Notes");
        assertThat(result.prompt()).isEqualTo("Draw a cat");
        assertThat(result.status()).isEqualTo(AgentTemplate.STATUS_ACTIVE);
        assertThat(result.visibility()).isEqualTo(AgentTemplate.VISIBILITY_WORKSPACE);
        assertThat(result.billingMode()).isEqualTo(AgentTemplate.BILLING_MODE_FREE);
        assertThat(result.internalCost()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(result.createdAt()).isEqualTo(NOW);
    }

    @Test
    void rejectsATemplateWithoutName() {
        assertApiError(
                service.create(OWNER, new AgentTemplateWriteRequest(
                        "  ", null, "prompt", "hello", null, null, null, null, null, null)),
                "agent-template-name-required");
    }

    @Test
    void rejectsAnUnknownTemplateKind() {
        assertApiError(
                service.create(OWNER, new AgentTemplateWriteRequest(
                        "Atlas", null, "video", "hello", null, null, null, null, null, null)),
                "agent-template-kind-invalid");
    }

    @Test
    void rejectsAPromptTemplateWithoutPrompt() {
        assertApiError(
                service.create(OWNER, new AgentTemplateWriteRequest(
                        "Atlas", null, "prompt", "  ", null, null, null, null, null, null)),
                "agent-template-prompt-required");
    }

    @Test
    void rejectsASourceRunOwnedByAnotherSession() {
        allowCreate();
        var runId = UUID.randomUUID();
        var sessionId = UUID.randomUUID();
        var run = new AgentRunEntity();
        run.setSessionId(sessionId);
        when(runs.findById(runId)).thenReturn(Mono.just(run));
        when(sessions.require(OWNER, sessionId)).thenReturn(Mono.error(new ApiException(
                org.springframework.http.HttpStatus.NOT_FOUND,
                "agent-session-not-found",
                "Agent 会话不存在。")));

        var request = new AgentTemplateWriteRequest(
                "Atlas", null, "prompt", "hello", null, null, null, runId, null, null);

        assertApiError(service.create(OWNER, request), "agent-template-source-run-not-found");
        verify(templates, never()).insert(any());
    }

    @Test
    void hidesATemplateOwnedByAnotherIdentity() {
        var templateId = UUID.randomUUID();
        when(templates.findOwned(templateId, "alice", "workspace-a")).thenReturn(Mono.empty());

        assertApiError(service.view(OWNER, templateId), "agent-template-not-found");
    }

    @Test
    void rejectsAnUpdateWithAStaleVersion() {
        var existing = template(AgentTemplate.STATUS_ACTIVE, 2);
        when(templates.findOwned(existing.id(), "alice", "workspace-a"))
                .thenReturn(Mono.just(existing));

        var request = new AgentTemplateWriteRequest(
                "New name", null, null, null, null, null, null, null, null, 1);

        assertApiError(
                service.update(OWNER, existing.id(), request),
                "agent-template-version-conflict");
        verify(templates, never()).update(any(), anyInt());
    }

    @Test
    void mergesUnspecifiedFieldsOnUpdate() {
        var existing = template(AgentTemplate.STATUS_ACTIVE, 2);
        when(templates.findOwned(existing.id(), "alice", "workspace-a"))
                .thenReturn(Mono.just(existing));
        when(templates.update(any(), eq(2)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0)));

        var request = new AgentTemplateWriteRequest(
                null, null, null, "  New prompt  ", null, null, null, null, null, 2);

        var result = service.update(OWNER, existing.id(), request).block();

        assertThat(result).isNotNull();
        assertThat(result.name()).isEqualTo(existing.name());
        assertThat(result.prompt()).isEqualTo("New prompt");
        assertThat(result.billingMode()).isEqualTo(AgentTemplate.BILLING_MODE_FREE);
        assertThat(result.internalCost()).isEqualByComparingTo(BigDecimal.ZERO);
    }

    @Test
    void rejectsAnUpdateForAnArchivedTemplate() {
        var existing = template(AgentTemplate.STATUS_ARCHIVED, 2);
        when(templates.findOwned(existing.id(), "alice", "workspace-a"))
                .thenReturn(Mono.just(existing));

        var request = new AgentTemplateWriteRequest(
                "New name", null, null, null, null, null, null, null, null, 2);

        assertApiError(
                service.update(OWNER, existing.id(), request),
                "agent-template-archived");
    }

    @Test
    void rejectsReuseForAnArchivedTemplate() {
        var existing = template(AgentTemplate.STATUS_ARCHIVED, 2);
        when(templates.findOwned(existing.id(), "alice", "workspace-a"))
                .thenReturn(Mono.just(existing));

        assertApiError(service.reuse(OWNER, existing.id()), "agent-template-archived");
    }

    @Test
    void reuseReturnsAFreeDraftWithoutWritingOrBilling() {
        var existing = template(AgentTemplate.STATUS_ACTIVE, 3);
        when(templates.findOwned(existing.id(), "alice", "workspace-a"))
                .thenReturn(Mono.just(existing));

        var result = service.reuse(OWNER, existing.id()).block();

        assertThat(result).isNotNull();
        assertThat(result.sourceTemplateId()).isEqualTo(existing.id());
        assertThat(result.sourceVersion()).isEqualTo(3);
        assertThat(result.prompt()).isEqualTo(existing.prompt());
        assertThat(result.billingMode()).isEqualTo(AgentTemplate.BILLING_MODE_FREE);
        assertThat(result.internalCost()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(result.reusedAt()).isEqualTo(NOW);
        verify(templates).findOwned(existing.id(), "alice", "workspace-a");
        verify(templates, never()).insert(any());
        verify(templates, never()).update(any(), anyInt());
    }

    @Test
    void reusePreservesTheServerBillingPolicyWithoutCreatingAQuote() {
        var existing = template(
                AgentTemplate.STATUS_ACTIVE,
                3,
                AgentTemplate.BILLING_MODE_INTERNAL_SETTLEMENT,
                new BigDecimal("12.5000"));
        when(templates.findOwned(existing.id(), "alice", "workspace-a"))
                .thenReturn(Mono.just(existing));

        var result = service.reuse(OWNER, existing.id()).block();

        assertThat(result).isNotNull();
        assertThat(result.billingMode()).isEqualTo(AgentTemplate.BILLING_MODE_INTERNAL_SETTLEMENT);
        assertThat(result.internalCost()).isEqualByComparingTo("12.5000");
        verify(templates, never()).insert(any());
        verify(templates, never()).update(any(), anyInt());
    }

    @Test
    void clientWriteContractCannotSetBillingFields() {
        var components = java.util.Arrays.stream(AgentTemplateWriteRequest.class.getRecordComponents())
                .map(java.lang.reflect.RecordComponent::getName)
                .toList();

        assertThat(components).doesNotContain("billingMode", "billingLabel", "internalCost");
    }

    @Test
    void listsOnlyTheCurrentIdentityTemplates() {
        var existing = template(AgentTemplate.STATUS_ACTIVE, 1);
        when(templates.listActive("alice", "workspace-a", 100))
                .thenReturn(Flux.just(existing));

        var result = service.list(OWNER, 500).block();

        assertThat(result).isNotNull();
        assertThat(result.limit()).isEqualTo(100);
        assertThat(result.items()).extracting(AgentTemplate::id)
                .containsExactly(existing.id());
    }

    @Test
    void rejectsCreatesBeyondTheWindowLimit() {
        allowRisk();
        when(templates.countCreatedAfter(eq("alice"), eq("workspace-a"), any()))
                .thenReturn(Mono.just(10L));
        when(templates.countActiveInWorkspace("workspace-a")).thenReturn(Mono.just(0L));
        when(templates.countActiveOwned("alice", "workspace-a")).thenReturn(Mono.just(0L));

        assertApiError(service.create(OWNER, promptTemplate()), "agent-template-rate-limited");
    }

    @Test
    void rejectsCreatesBeyondTheWorkspaceCapacity() {
        allowRisk();
        when(templates.countCreatedAfter(eq("alice"), eq("workspace-a"), any()))
                .thenReturn(Mono.just(0L));
        when(templates.countActiveInWorkspace("workspace-a")).thenReturn(Mono.just(1000L));
        when(templates.countActiveOwned("alice", "workspace-a")).thenReturn(Mono.just(0L));

        assertApiError(service.create(OWNER, promptTemplate()), "agent-template-capacity-limit");
    }

    @Test
    void rejectsCreatesBeyondTheOwnerCapacity() {
        allowRisk();
        when(templates.countCreatedAfter(eq("alice"), eq("workspace-a"), any()))
                .thenReturn(Mono.just(0L));
        when(templates.countActiveInWorkspace("workspace-a")).thenReturn(Mono.just(0L));
        when(templates.countActiveOwned("alice", "workspace-a")).thenReturn(Mono.just(100L));

        assertApiError(service.create(OWNER, promptTemplate()), "agent-template-capacity-limit");
    }

    @Test
    void rejectsCreatesWhenRiskGuardDeniesTheOwner() {
        when(riskGuard.evaluate("agent-template", "alice:workspace-a"))
                .thenReturn(Mono.just(new RiskDecision(
                        false, 1L, Duration.ofSeconds(30), Duration.ZERO)));

        assertApiError(service.create(OWNER, promptTemplate()), "agent-template-rate-limited");
    }

    @Test
    void failsClosedWhenRiskGuardIsUnavailable() {
        when(riskGuard.evaluate("agent-template", "alice:workspace-a"))
                .thenReturn(Mono.error(new IllegalStateException("redis down")));

        assertApiError(
                service.create(OWNER, promptTemplate()),
                "agent-template-risk-check-unavailable");
    }

    @Test
    void rejectsANullTemplateIdentifier() {
        assertApiError(service.view(OWNER, null), "agent-template-not-found");
    }

    private void allowCreate() {
        allowRisk();
        lenient().when(templates.countCreatedAfter(eq("alice"), eq("workspace-a"), any()))
                .thenReturn(Mono.just(0L));
        lenient().when(templates.countActiveInWorkspace("workspace-a")).thenReturn(Mono.just(0L));
        lenient().when(templates.countActiveOwned("alice", "workspace-a")).thenReturn(Mono.just(0L));
    }

    private void allowRisk() {
        when(riskGuard.evaluate("agent-template", "alice:workspace-a"))
                .thenReturn(Mono.just(RiskDecision.permit()));
    }

    private static AgentTemplateWriteRequest promptTemplate() {
        return new AgentTemplateWriteRequest(
                "Atlas", null, "prompt", "hello", null, null, null, null, null, null);
    }

    private static AgentTemplate template(String status, int version) {
        return template(status, version, AgentTemplate.BILLING_MODE_FREE, BigDecimal.ZERO);
    }

    private static AgentTemplate template(
            String status, int version, String billingMode, BigDecimal internalCost) {
        return new AgentTemplate(
                UUID.randomUUID(),
                "alice",
                "workspace-a",
                "Atlas",
                "Notes",
                AgentTemplate.KIND_PROMPT,
                "old prompt",
                null,
                java.util.Map.of("model", "qwen"),
                "java",
                null,
                AgentTemplate.VISIBILITY_PRIVATE,
                status,
                version,
                billingMode,
                internalCost,
                NOW,
                NOW);
    }

    private static void assertApiError(Mono<?> result, String code) {
        StepVerifier.create(result)
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> assertThat(api.getCode())
                                .isEqualTo(code)))
                .verify();
    }
}
