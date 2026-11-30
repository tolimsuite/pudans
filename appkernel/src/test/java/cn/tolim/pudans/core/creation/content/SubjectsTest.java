package cn.tolim.pudans.core.creation.content;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.contract.creation.Subject;
import cn.tolim.pudans.contract.creation.dto.SubjectUpsertRequest;
import cn.tolim.pudans.core.creation.archive.Assets;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.creation.SubjectRepository;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class SubjectsTest {

    private static final Instant NOW = Instant.parse("2026-11-25T08:00:00Z");

    private static final RequestIdentity ALICE = new RequestIdentity("alice", "workspace-a");

    @Mock
    SubjectRepository subjects;

    @Mock
    Assets assets;

    private Subjects service;

    @BeforeEach
    void setUp() {
        service = new Subjects(subjects, assets);
        service.setClock(Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void listsOnlyTheCurrentOwnerAndWorkspaceWithAnEmptyState() {
        when(subjects.listMine("alice", "workspace-a", null, 21)).thenReturn(Mono.just(List.of()));

        StepVerifier.create(service.mine(ALICE, null, null))
                .assertNext(page -> {
                    assertThat(page.items()).isEmpty();
                    assertThat(page.nextCursor()).isNull();
                    assertThat(page.emptyState()).isNotBlank();
                })
                .verifyComplete();
    }

    @Test
    void listsEverySubjectForAdministrativeInspection() {
        var subject = subject(
                UUID.randomUUID(), "bob", "workspace-b", "active", CreationValues.VISIBILITY_PRIVATE);
        when(subjects.listAll(null, 21)).thenReturn(Mono.just(List.of(subject)));

        StepVerifier.create(service.all(null, null))
                .assertNext(page -> {
                    assertThat(page.items()).extracting(Subject::id).containsExactly(subject.id());
                    assertThat(page.items().getFirst().ownerId()).isEqualTo("bob");
                    assertThat(page.items().getFirst().workspaceId()).isEqualTo("workspace-b");
                    assertThat(page.limit()).isEqualTo(20);
                })
                .verifyComplete();
    }

    @Test
    void hidesAnotherOwnersPrivateSubject() {
        var subjectId = UUID.randomUUID();
        when(subjects.findById(subjectId)).thenReturn(Mono.just(subject(
                subjectId, "bob", "workspace-a", "active", CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.view(ALICE, subjectId))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(404);
                            assertThat(api.getCode()).isEqualTo("subject-not-found");
                        }))
                .verify();
    }

    @Test
    void exposesAPublicActiveSubject() {
        var subjectId = UUID.randomUUID();
        when(subjects.findById(subjectId)).thenReturn(Mono.just(subject(
                subjectId, "bob", "workspace-b", Map.of("private", "value"))));

        StepVerifier.create(service.view(ALICE, subjectId))
                .assertNext(subject -> {
                    assertThat(subject.id()).isEqualTo(subjectId);
                    assertThat(subject.name()).isEqualTo("subject");
                    assertThat(subject.ownerId()).isNull();
                    assertThat(subject.workspaceId()).isNull();
                    assertThat(subject.metadata()).isEmpty();
                })
                .verifyComplete();
    }

    @Test
    void allowsAnOwnerToViewAPrivateSubject() {
        var subjectId = UUID.randomUUID();
        when(subjects.findById(subjectId)).thenReturn(Mono.just(subject(
                subjectId, "alice", "workspace-a", "active", CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.view(ALICE, subjectId))
                .assertNext(subject -> {
                    assertThat(subject.id()).isEqualTo(subjectId);
                    assertThat(subject.ownerId()).isEqualTo("alice");
                    assertThat(subject.workspaceId()).isEqualTo("workspace-a");
                })
                .verifyComplete();
    }

    @Test
    void hidesALegacyWorkspaceVisibleSubjectFromOtherWorkspaceMembers() {
        var subjectId = UUID.randomUUID();
        when(subjects.findById(subjectId)).thenReturn(Mono.just(subject(
                subjectId, "bob", "workspace-a", "active", "workspace")));

        StepVerifier.create(service.view(ALICE, subjectId))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(404);
                            assertThat(api.getCode()).isEqualTo("subject-not-found");
                        }))
                .verify();
    }

    @Test
    void createsAnOwnerScopedSubjectWithDefaults() {
        var request = new SubjectUpsertRequest(
                " 角色甲 ",
                " 描述 ",
                null,
                null,
                List.of(" 标签 ", "标签"),
                Map.of("hair", "long"),
                null);
        when(subjects.insert(any(Subject.class)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0, Subject.class)));

        StepVerifier.create(service.create(ALICE, request))
                .assertNext(subject -> {
                    assertThat(subject.ownerId()).isEqualTo("alice");
                    assertThat(subject.workspaceId()).isEqualTo("workspace-a");
                    assertThat(subject.name()).isEqualTo("角色甲");
                    assertThat(subject.description()).isEqualTo("描述");
                    assertThat(subject.kind()).isEqualTo("character");
                    assertThat(subject.tags()).containsExactly("标签");
                    assertThat(subject.metadata()).containsEntry("hair", "long");
                    assertThat(subject.status()).isEqualTo(CreationValues.SUBJECT_STATUS_ACTIVE);
                    assertThat(subject.visibility()).isEqualTo(CreationValues.VISIBILITY_PRIVATE);
                    assertThat(subject.createdAt()).isEqualTo(NOW);
                    assertThat(subject.updatedAt()).isEqualTo(NOW);
                })
                .verifyComplete();
        verify(assets, never()).require(any(), any());
    }

    @Test
    void requiresASubjectName() {
        var request = new SubjectUpsertRequest(" ", null, null, null, List.of(), Map.of(), null);

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(400);
                            assertThat(api.getCode()).isEqualTo("subject-name-required");
                        }))
                .verify();
        verify(subjects, never()).insert(any());
    }

    @Test
    void rejectsAnUnknownSubjectKind() {
        var request =
                new SubjectUpsertRequest("角色", null, "animal", null, List.of(), Map.of(), null);

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(400);
                            assertThat(api.getCode()).isEqualTo("subject-kind-invalid");
                        }))
                .verify();
        verify(subjects, never()).insert(any());
    }

    @Test
    void rejectsAWorkspaceVisibilityUntilWorkspaceReadsAreSupported() {
        var request =
                new SubjectUpsertRequest("角色", null, null, null, List.of(), Map.of(), "workspace");

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(400);
                            assertThat(api.getCode()).isEqualTo("subject-visibility-invalid");
                        }))
                .verify();
        verify(subjects, never()).insert(any());
    }

    @Test
    void rejectsTooManySubjectTags() {
        var tags = IntStream.range(0, 21).mapToObj(index -> "tag-" + index).toList();
        var request = new SubjectUpsertRequest("角色", null, null, null, tags, Map.of(), null);

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(400);
                            assertThat(api.getCode()).isEqualTo("subject-tags-too-many");
                        }))
                .verify();
        verify(subjects, never()).insert(any());
    }

    @Test
    void rejectsAnOverlongSubjectTag() {
        var tag = "x".repeat(65);
        var request =
                new SubjectUpsertRequest("角色", null, null, null, List.of(tag), Map.of(), null);

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(400);
                            assertThat(api.getCode()).isEqualTo("subject-tag-too-long");
                        }))
                .verify();
        verify(subjects, never()).insert(any());
    }

    @Test
    void rejectsAnAvatarAssetOwnedByAnotherIdentity() {
        var assetId = UUID.randomUUID();
        when(assets.require(ALICE, assetId)).thenReturn(Mono.error(new ApiException(
                HttpStatus.NOT_FOUND, "asset-not-found", "资产不存在。")));
        var request =
                new SubjectUpsertRequest("角色", null, null, assetId, List.of(), Map.of(), null);

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(404);
                            assertThat(api.getCode()).isEqualTo("asset-not-found");
                        }))
                .verify();
        verify(subjects, never()).insert(any());
    }

    @Test
    void mapsADuplicateSubjectNameToAConflict() {
        var request =
                new SubjectUpsertRequest("角色", null, null, null, List.of(), Map.of(), null);
        when(subjects.insert(any(Subject.class)))
                .thenReturn(Mono.error(new DataIntegrityViolationException("duplicate")));

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(409);
                            assertThat(api.getCode()).isEqualTo("subject-name-conflict");
                        }))
                .verify();
    }

    @Test
    void updatesAnOwnedSubjectWhileKeepingItsIdentityAndCreationTime() {
        var subjectId = UUID.randomUUID();
        var existing = subject(
                subjectId, "alice", "workspace-a", "active", CreationValues.VISIBILITY_PRIVATE);
        when(subjects.findById(subjectId)).thenReturn(Mono.just(existing));
        when(subjects.update(any(Subject.class)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0, Subject.class)));
        var request = new SubjectUpsertRequest(
                "新角色", "新描述", "scene", null, List.of("新"), Map.of(), "public");

        StepVerifier.create(service.update(ALICE, subjectId, request))
                .assertNext(subject -> {
                    assertThat(subject.id()).isEqualTo(subjectId);
                    assertThat(subject.ownerId()).isEqualTo("alice");
                    assertThat(subject.workspaceId()).isEqualTo("workspace-a");
                    assertThat(subject.name()).isEqualTo("新角色");
                    assertThat(subject.kind()).isEqualTo("scene");
                    assertThat(subject.visibility()).isEqualTo(CreationValues.VISIBILITY_PUBLIC);
                    assertThat(subject.createdAt()).isEqualTo(NOW);
                })
                .verifyComplete();
    }

    @Test
    void hidesAnotherOwnersSubjectFromUpdates() {
        var subjectId = UUID.randomUUID();
        when(subjects.findById(subjectId)).thenReturn(Mono.just(subject(
                subjectId, "bob", "workspace-a", "active", CreationValues.VISIBILITY_PRIVATE)));
        var request =
                new SubjectUpsertRequest("角色", null, null, null, List.of(), Map.of(), null);

        StepVerifier.create(service.update(ALICE, subjectId, request))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(404);
                            assertThat(api.getCode()).isEqualTo("subject-not-found");
                        }))
                .verify();
        verify(subjects, never()).update(any());
    }

    @Test
    void rejectsUpdatesOnAnArchivedSubject() {
        var subjectId = UUID.randomUUID();
        when(subjects.findById(subjectId)).thenReturn(Mono.just(subject(
                subjectId, "alice", "workspace-a", "archived", CreationValues.VISIBILITY_PRIVATE)));
        var request =
                new SubjectUpsertRequest("角色", null, null, null, List.of(), Map.of(), null);

        StepVerifier.create(service.update(ALICE, subjectId, request))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(409);
                            assertThat(api.getCode()).isEqualTo("subject-archived");
                        }))
                .verify();
        verify(subjects, never()).update(any());
    }

    @Test
    void archivesAnOwnedSubjectWithoutDeletingIt() {
        var subjectId = UUID.randomUUID();
        var archived = subject(
                subjectId, "alice", "workspace-a", "archived", CreationValues.VISIBILITY_PRIVATE);
        when(subjects.findById(subjectId)).thenReturn(Mono.just(subject(
                subjectId, "alice", "workspace-a", "active", CreationValues.VISIBILITY_PRIVATE)));
        when(subjects.archive(subjectId, "alice", "workspace-a", NOW))
                .thenReturn(Mono.just(archived));

        StepVerifier.create(service.archive(ALICE, subjectId))
                .assertNext(subject -> assertThat(subject.status())
                        .isEqualTo(CreationValues.SUBJECT_STATUS_ARCHIVED))
                .verifyComplete();
        verify(subjects).archive(subjectId, "alice", "workspace-a", NOW);
    }

    @Test
    void hidesAnotherOwnersSubjectFromArchiving() {
        var subjectId = UUID.randomUUID();
        when(subjects.findById(subjectId)).thenReturn(Mono.just(subject(
                subjectId, "bob", "workspace-a", "active", CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.archive(ALICE, subjectId))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(404);
                            assertThat(api.getCode()).isEqualTo("subject-not-found");
                        }))
                .verify();
        verify(subjects, never()).archive(any(), any(), any(), any());
    }

    private static Subject subject(
            UUID id, String owner, String workspace, String status, String visibility) {
        return subject(id, owner, workspace, Map.of(), status, visibility);
    }

    private static Subject subject(
            UUID id, String owner, String workspace, Map<String, Object> metadata) {
        return subject(
                id,
                owner,
                workspace,
                metadata,
                CreationValues.SUBJECT_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PUBLIC);
    }

    private static Subject subject(
            UUID id,
            String owner,
            String workspace,
            Map<String, Object> metadata,
            String status,
            String visibility) {
        return new Subject(
                id,
                owner,
                workspace,
                "subject",
                "description",
                "character",
                null,
                List.of(),
                metadata,
                status,
                visibility,
                NOW,
                NOW);
    }
}
