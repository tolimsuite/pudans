package cn.tolim.pudans.core.agent.endpoint;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.AgentTemplate;
import cn.tolim.pudans.contract.agent.dto.AgentTemplatePage;
import cn.tolim.pudans.contract.agent.dto.AgentTemplateReuseDraft;
import cn.tolim.pudans.core.agent.runtime.AgentTemplateAudit;
import cn.tolim.pudans.core.agent.runtime.AgentTemplates;
import cn.tolim.pudans.infra.utils.ReactiveRequestIdentity;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class AgentTemplateEndpointTest {

    @Mock
    AgentTemplates templates;

    @Mock
    AgentTemplateAudit audits;

    @Mock
    ReactiveRequestIdentity identity;

    private WebTestClient client;

    @BeforeEach
    void setUp() {
        var endpoint = new AgentTemplateEndpoint(templates, audits, identity);
        client = WebTestClient.bindToRouterFunction(endpoint.endpoint()).build();
    }

    @Test
    void createsATemplateForTheCurrentOwner() {
        when(identity.resolve(any()))
                .thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(templates.create(any(), any())).thenReturn(Mono.just(template()));
        when(audits.created(any(), any())).thenReturn(Mono.empty());

        client.post()
                .uri("/agenttemplates/-/create")
                .header("Content-Type", "application/json")
                .bodyValue("{\"name\":\"Atlas\",\"kind\":\"prompt\",\"prompt\":\"hello\"}")
                .exchange()
                .expectStatus()
                .isCreated()
                .expectBody()
                .jsonPath("$.name")
                .isEqualTo("Atlas")
                .jsonPath("$.ownerId")
                .isEqualTo("alice")
                .jsonPath("$.billingMode")
                .isEqualTo("FREE");
        verify(audits).created(any(), any());
    }

    @Test
    void listsTemplatesForTheCurrentOwner() {
        when(identity.resolve(any()))
                .thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(templates.list(any(), anyInt()))
                .thenReturn(Mono.just(new AgentTemplatePage(List.of(template()), 100)));

        client.get()
                .uri("/agenttemplates/-/mine")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.items[0].name")
                .isEqualTo("Atlas");
    }

    @Test
    void readsOneTemplate() {
        var template = template();
        when(identity.resolve(any()))
                .thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(templates.view(any(), any())).thenReturn(Mono.just(template));

        client.get()
                .uri("/agenttemplates/{id}/view", template.id())
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.id")
                .isEqualTo(template.id().toString());
    }

    @Test
    void updatesOneTemplateAndRecordsAudit() {
        var template = template();
        when(identity.resolve(any()))
                .thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(templates.update(any(), any(), any())).thenReturn(Mono.just(template));
        when(audits.updated(any(), any())).thenReturn(Mono.empty());

        client.put()
                .uri("/agenttemplates/{id}/update", template.id())
                .header("Content-Type", "application/json")
                .bodyValue("{\"name\":\"Atlas\",\"version\":2}")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.id")
                .isEqualTo(template.id().toString());
        verify(audits).updated(any(), any());
    }

    @Test
    void archivesOneTemplateAndRecordsAudit() {
        var template = template();
        when(identity.resolve(any()))
                .thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(templates.archive(any(), any())).thenReturn(Mono.just(template));
        when(audits.archived(any(), any())).thenReturn(Mono.empty());

        client.post()
                .uri("/agenttemplates/{id}/archive", template.id())
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.id")
                .isEqualTo(template.id().toString());
        verify(audits).archived(any(), any());
    }

    @Test
    void reusesOneTemplateAndRecordsAudit() {
        var draft = reuseDraft();
        when(identity.resolve(any()))
                .thenReturn(Mono.just(new RequestIdentity("alice", "workspace-a")));
        when(templates.reuse(any(), any())).thenReturn(Mono.just(draft));
        when(audits.reused(any(), any())).thenReturn(Mono.empty());

        client.post()
                .uri("/agenttemplates/{id}/reuse", draft.sourceTemplateId())
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.sourceTemplateId")
                .isEqualTo(draft.sourceTemplateId().toString())
                .jsonPath("$.billingMode")
                .isEqualTo("FREE");
        verify(audits).reused(any(), any());
    }

    @Test
    void rejectsAnInvalidTemplateIdentifier() {
        client.get()
                .uri("/agenttemplates/not-a-uuid/view")
                .exchange()
                .expectStatus()
                .isBadRequest();
    }

    @Test
    void rejectsAnInvalidLimit() {
        client.get()
                .uri("/agenttemplates/-/mine?limit=abc")
                .exchange()
                .expectStatus()
                .isBadRequest();
    }

    private static AgentTemplate template() {
        return new AgentTemplate(
                UUID.randomUUID(),
                "alice",
                "workspace-a",
                "Atlas",
                null,
                AgentTemplate.KIND_PROMPT,
                "hello",
                null,
                Map.of(),
                null,
                null,
                AgentTemplate.VISIBILITY_PRIVATE,
                AgentTemplate.STATUS_ACTIVE,
                2,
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
                "hello",
                null,
                Map.of(),
                null,
                null,
                AgentTemplate.VISIBILITY_PRIVATE,
                2,
                AgentTemplate.BILLING_MODE_FREE,
                BigDecimal.ZERO,
                Instant.now());
    }
}
