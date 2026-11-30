package cn.tolim.pudans.core.creation.endpoint;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.contract.creation.Subject;
import cn.tolim.pudans.contract.creation.dto.SubjectPage;
import cn.tolim.pudans.contract.creation.dto.SubjectUpsertRequest;
import cn.tolim.pudans.core.creation.content.Subjects;
import cn.tolim.pudans.infra.utils.ReactiveRequestIdentity;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class SubjectEndpointTest {

    private static final Instant NOW = Instant.parse("2026-11-27T08:00:00Z");

    private static final RequestIdentity ALICE = new RequestIdentity("alice", "workspace-a");

    @Mock
    Subjects subjects;

    @Mock
    ReactiveRequestIdentity identity;

    @Mock
    CreationAudit audits;

    private WebTestClient client;

    @BeforeEach
    void setUp() {
        var endpoint = new SubjectEndpoint(subjects, identity, audits);
        client = WebTestClient.bindToRouterFunction(endpoint.endpoint()).build();
        lenient().when(audits.record(any(), any(), any(), any(), anyMap())).thenReturn(Mono.empty());
    }

    @Test
    void listsTheCurrentUsersSubjects() {
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(subjects.mine(ALICE, null, null))
                .thenReturn(Mono.just(new SubjectPage(
                        List.of(), null, 20, "暂无主体。", NOW)));

        client.get()
                .uri("/subjects/-/mine")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.emptyState")
                .isEqualTo("暂无主体。");
    }

    @Test
    void listsEverySubjectForAdministration() {
        when(subjects.all(null, null))
                .thenReturn(Mono.just(new SubjectPage(
                        List.of(), null, 20, "暂无主体。", NOW)));

        client.get()
                .uri("/subjects/-/all")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.items")
                .isArray();
    }

    @Test
    void viewsASubject() {
        var subjectId = UUID.randomUUID();
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(subjects.view(ALICE, subjectId)).thenReturn(Mono.just(subject(subjectId)));

        client.get()
                .uri("/subjects/{id}/view", subjectId)
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.id")
                .isEqualTo(subjectId.toString());
    }

    @Test
    void createsASubjectAndRecordsAnAudit() {
        var request = new SubjectUpsertRequest(
                "角色", null, "character", null, List.of(), Map.of(), null);
        var created = subject(UUID.randomUUID());
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(subjects.create(ALICE, request)).thenReturn(Mono.just(created));

        client.post()
                .uri("/subjects/-/create")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(request)
                .exchange()
                .expectStatus()
                .isCreated()
                .expectBody()
                .jsonPath("$.id")
                .isEqualTo(created.id().toString());

        verify(audits).record(
                any(),
                eq("CREATE_SUBJECT"),
                eq("Subject"),
                eq(created.id().toString()),
                anyMap());
    }

    @Test
    void updatesASubjectAndRecordsAnAudit() {
        var subjectId = UUID.randomUUID();
        var request = new SubjectUpsertRequest(
                "新名称", null, "character", null, List.of(), Map.of(), null);
        var updated = subject(subjectId);
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(subjects.update(ALICE, subjectId, request)).thenReturn(Mono.just(updated));

        client.put()
                .uri("/subjects/{id}", subjectId)
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(request)
                .exchange()
                .expectStatus()
                .isOk();

        verify(audits).record(
                any(),
                eq("UPDATE_SUBJECT"),
                eq("Subject"),
                eq(subjectId.toString()),
                anyMap());
    }

    @Test
    void archivesASubjectAndRecordsAnAudit() {
        var subjectId = UUID.randomUUID();
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(subjects.archive(ALICE, subjectId)).thenReturn(Mono.just(subject(subjectId)));

        client.post()
                .uri("/subjects/{id}/archive", subjectId)
                .exchange()
                .expectStatus()
                .isOk();

        verify(audits).record(
                any(),
                eq("ARCHIVE_SUBJECT"),
                eq("Subject"),
                eq(subjectId.toString()),
                anyMap());
    }

    @Test
    void rejectsAnInvalidSubjectIdentifier() {
        client.get()
                .uri("/subjects/not-a-uuid/view")
                .exchange()
                .expectStatus()
                .isNotFound();
    }

    private static Subject subject(UUID id) {
        return new Subject(
                id,
                ALICE.ownerId(),
                ALICE.workspaceId(),
                "角色",
                null,
                "character",
                null,
                List.of(),
                Map.of(),
                CreationValues.SUBJECT_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE,
                NOW,
                NOW);
    }
}
