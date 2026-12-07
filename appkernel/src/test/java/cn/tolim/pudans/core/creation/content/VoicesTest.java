package cn.tolim.pudans.core.creation.content;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.creation.Asset;
import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.contract.creation.VoiceProfile;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileCreateRequest;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileSystemCreateRequest;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileUpdateRequest;
import cn.tolim.pudans.contract.creation.dto.VoicePreviewRequest;
import cn.tolim.pudans.core.creation.archive.Assets;
import cn.tolim.pudans.core.creation.provider.VoiceProviderGateway;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.creation.VoiceRepository;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
class VoicesTest {

    private static final Instant NOW = Instant.parse("2026-11-27T08:00:00Z");

    private static final RequestIdentity ALICE = new RequestIdentity("alice", "workspace-a");

    @Mock
    VoiceRepository voices;

    @Mock
    Assets assets;

    @Mock
    VoiceProviderGateway provider;

    private Voices service;

    @BeforeEach
    void setUp() {
        service = new Voices(voices, assets, provider);
        service.setClock(Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void listsOnlyTheCurrentOwnersVoices() {
        var voice = voice(
                UUID.randomUUID(),
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE);
        when(voices.listMine("alice", "workspace-a", null, 21))
                .thenReturn(Mono.just(List.of(voice)));

        StepVerifier.create(service.mine(ALICE, null, null))
                .assertNext(page -> {
                    assertThat(page.items()).containsExactly(voice);
                    assertThat(page.limit()).isEqualTo(20);
                    assertThat(page.emptyState()).isNull();
                })
                .verifyComplete();
    }

    @Test
    void listsOnlyActivePublicVoicesForReuse() {
        when(voices.listPublic(null, 21)).thenReturn(Mono.just(List.of()));

        StepVerifier.create(service.publicVoices(null, null))
                .assertNext(page -> {
                    assertThat(page.items()).isEmpty();
                    assertThat(page.emptyState()).isEqualTo("暂无公开音色。");
                })
                .verifyComplete();
    }

    @Test
    void redactsProviderIdentityAndOwnershipFromThePublicVoiceList() {
        var voice = sensitiveVoice(
                UUID.randomUUID(), "bob", "workspace-b", CreationValues.VISIBILITY_PUBLIC);
        when(voices.listPublic(null, 21)).thenReturn(Mono.just(List.of(voice)));

        StepVerifier.create(service.publicVoices(null, null))
                .assertNext(page -> {
                    var item = page.items().getFirst();
                    assertThat(item.id()).isEqualTo(voice.id());
                    assertThat(item.name()).isEqualTo(voice.name());
                    assertThat(item.providerModelId()).isEqualTo(voice.providerModelId());
                    assertThat(item.ownerId()).isNull();
                    assertThat(item.workspaceId()).isNull();
                    assertThat(item.providerVoiceId()).isNull();
                    assertThat(item.sourceAssetId()).isNull();
                    assertThat(item.consentReference()).isNull();
                    assertThat(item.designPrompt()).isNull();
                    assertThat(item.metadata())
                            .containsEntry("language", "ja")
                            .containsEntry("instruction", "温柔")
                            .containsEntry("sampleText", "こんにちは、これは音声テストです。")
                            .containsEntry("durationMs", 12000)
                            .doesNotContainKeys("tone", "credential");
                })
                .verifyComplete();
    }

    @Test
    void listsEveryVoiceForAdministration() {
        when(voices.listAll(null, 21)).thenReturn(Mono.just(List.of()));

        StepVerifier.create(service.all(null, null))
                .assertNext(page -> assertThat(page.items()).isEmpty())
                .verifyComplete();
    }

    @Test
    void createsACloneOnlyAfterTheProviderConfirmsTheVoice() {
        var assetId = UUID.randomUUID();
        var request = new VoiceProfileCreateRequest(
                " 我的音色 ",
                CreationValues.VOICE_KIND_CLONED,
                assetId,
                " consent-1 ",
                null,
                Map.of("language", "zh"));
        when(assets.require(ALICE, assetId)).thenReturn(Mono.just(audioAsset(assetId)));
        when(provider.provider()).thenReturn(CreationValues.VOICE_PROVIDER_QWEN);
        when(provider.configured()).thenReturn(true);
        when(provider.create(any(VoiceProviderGateway.VoiceRegistration.class)))
                .thenReturn(Mono.just(new VoiceProviderGateway.CreatedVoice(
                        "qwen-audio-tts", "provider-voice-1")));
        when(voices.insert(any(VoiceProfile.class)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0, VoiceProfile.class)));

        StepVerifier.create(service.create(ALICE, request))
                .assertNext(voice -> {
                    assertThat(voice.ownerId()).isEqualTo("alice");
                    assertThat(voice.workspaceId()).isEqualTo("workspace-a");
                    assertThat(voice.name()).isEqualTo("我的音色");
                    assertThat(voice.kind()).isEqualTo(CreationValues.VOICE_KIND_CLONED);
                    assertThat(voice.provider()).isEqualTo(CreationValues.VOICE_PROVIDER_QWEN);
                    assertThat(voice.providerModelId()).isEqualTo("qwen-audio-tts");
                    assertThat(voice.providerVoiceId()).isEqualTo("provider-voice-1");
                    assertThat(voice.status()).isEqualTo(CreationValues.VOICE_STATUS_ACTIVE);
                    assertThat(voice.visibility()).isEqualTo(CreationValues.VISIBILITY_PRIVATE);
                    assertThat(voice.sourceAssetId()).isEqualTo(assetId);
                    assertThat(voice.consentReference()).isEqualTo("consent-1");
                    assertThat(voice.verifiedAt()).isEqualTo(NOW);
                })
                .verifyComplete();
    }

    @Test
    void createsACloneWithoutConsentReference() {
        var assetId = UUID.randomUUID();
        when(assets.require(ALICE, assetId)).thenReturn(Mono.just(audioAsset(assetId)));
        when(provider.provider()).thenReturn(CreationValues.VOICE_PROVIDER_QWEN);
        when(provider.configured()).thenReturn(true);
        when(provider.create(any(VoiceProviderGateway.VoiceRegistration.class)))
                .thenReturn(Mono.just(new VoiceProviderGateway.CreatedVoice(
                        "qwen-audio-tts", "provider-voice-1")));
        when(voices.insert(any(VoiceProfile.class)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0, VoiceProfile.class)));
        var request = new VoiceProfileCreateRequest(
                "我的音色",
                CreationValues.VOICE_KIND_CLONED,
                assetId,
                null,
                null,
                Map.of());

        StepVerifier.create(service.create(ALICE, request))
                .assertNext(voice -> {
                    assertThat(voice.consentReference()).isNull();
                    assertThat(voice.sourceAssetId()).isEqualTo(assetId);
                    assertThat(voice.status()).isEqualTo(CreationValues.VOICE_STATUS_ACTIVE);
                })
                .verifyComplete();
    }

    @Test
    void rejectsCloningFromANonAudioAsset() {
        var assetId = UUID.randomUUID();
        when(assets.require(ALICE, assetId)).thenReturn(Mono.just(imageAsset(assetId)));
        var request = new VoiceProfileCreateRequest(
                "我的音色",
                CreationValues.VOICE_KIND_CLONED,
                assetId,
                "consent-1",
                null,
                Map.of());

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 400, "voice-sample-invalid"))
                .verify();
        verify(voices, never()).insert(any());
    }

    @Test
    void rejectsCloningFromAnAssetOwnedByAnotherUserOrWorkspace() {
        var assetId = UUID.randomUUID();
        when(assets.require(ALICE, assetId))
                .thenReturn(Mono.error(new ApiException(
                        HttpStatus.NOT_FOUND, "asset-not-found", "资产不存在。")));
        var request = new VoiceProfileCreateRequest(
                "我的音色",
                CreationValues.VOICE_KIND_CLONED,
                assetId,
                "consent-1",
                null,
                Map.of());

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 404, "asset-not-found"))
                .verify();
        verify(provider, never()).create(any());
        verify(voices, never()).insert(any());
    }

    @Test
    void failsClosedWhenTheVoiceProviderIsNotConfigured() {
        var request = new VoiceProfileCreateRequest(
                "设计音色",
                CreationValues.VOICE_KIND_DESIGNED,
                null,
                null,
                "温柔的女声",
                Map.of());
        when(provider.provider()).thenReturn(CreationValues.VOICE_PROVIDER_QWEN);
        when(provider.configured()).thenReturn(false);

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 503, "voice-provider-not-configured"))
                .verify();
        verify(provider, never()).create(any());
        verify(voices, never()).insert(any());
    }

    @Test
    void rejectsSystemVoiceCreationByUsers() {
        var request = new VoiceProfileCreateRequest(
                "系统音色",
                CreationValues.VOICE_KIND_SYSTEM,
                null,
                null,
                null,
                Map.of());

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 400, "voice-kind-invalid"))
                .verify();
        verify(voices, never()).insert(any());
    }

    @Test
    void mapsADuplicateVoiceNameToAConflict() {
        var request = new VoiceProfileCreateRequest(
                "设计音色",
                CreationValues.VOICE_KIND_DESIGNED,
                null,
                null,
                "温柔的女声",
                Map.of());
        when(provider.provider()).thenReturn(CreationValues.VOICE_PROVIDER_QWEN);
        when(provider.configured()).thenReturn(true);
        when(provider.create(any(VoiceProviderGateway.VoiceRegistration.class)))
                .thenReturn(Mono.just(new VoiceProviderGateway.CreatedVoice(
                        "qwen-audio-tts", "provider-voice-1")));
        when(voices.insert(any(VoiceProfile.class)))
                .thenReturn(Mono.error(new DataIntegrityViolationException("duplicate")));

        StepVerifier.create(service.create(ALICE, request))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 409, "voice-name-conflict"))
                .verify();
    }

    @Test
    void hidesAnotherUsersPrivateVoice() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "bob",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.view(ALICE, voiceId))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 404, "voice-not-found"))
                .verify();
    }

    @Test
    void exposesAnActivePublicVoice() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "bob",
                "workspace-b",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PUBLIC)));

        StepVerifier.create(service.view(ALICE, voiceId))
                .assertNext(voice -> {
                    assertThat(voice.id()).isEqualTo(voiceId);
                    assertThat(voice.ownerId()).isNull();
                    assertThat(voice.workspaceId()).isNull();
                    assertThat(voice.providerVoiceId()).isNull();
                    assertThat(voice.consentReference()).isNull();
                })
                .verifyComplete();
    }

    @Test
    void showsAnOwnedVoiceWithItsProviderIdentity() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(sensitiveVoice(
                voiceId, "alice", "workspace-a", CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.view(ALICE, voiceId))
                .assertNext(voice -> {
                    assertThat(voice.ownerId()).isEqualTo("alice");
                    assertThat(voice.workspaceId()).isEqualTo("workspace-a");
                    assertThat(voice.providerVoiceId()).isEqualTo("provider-voice-1");
                    assertThat(voice.consentReference()).isEqualTo("consent-1");
                    assertThat(voice.metadata()).containsEntry("tone", "warm");
                })
                .verifyComplete();
    }

    @Test
    void resolvesAnOwnedActiveVoiceForSpeech() {
        var voiceId = UUID.randomUUID();
        var active = voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE);
        when(voices.findById(voiceId)).thenReturn(Mono.just(active));

        StepVerifier.create(service.requireUsableForSpeech(ALICE, voiceId))
                .assertNext(voice -> {
                    assertThat(voice.id()).isEqualTo(voiceId);
                    assertThat(voice.providerVoiceId()).isEqualTo("provider-voice-1");
                })
                .verifyComplete();
    }

    @Test
    void resolvesAnActivePublicVoiceForSpeech() {
        var voiceId = UUID.randomUUID();
        var publicVoice = voice(
                voiceId,
                "bob",
                "workspace-b",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PUBLIC);
        when(voices.findById(voiceId)).thenReturn(Mono.just(publicVoice));

        StepVerifier.create(service.requireUsableForSpeech(ALICE, voiceId))
                .assertNext(voice -> {
                    assertThat(voice.id()).isEqualTo(voiceId);
                    assertThat(voice.providerVoiceId()).isEqualTo("provider-voice-1");
                })
                .verifyComplete();
    }

    @Test
    void rejectsSpeechWithoutAVoiceIdentifier() {
        StepVerifier.create(service.requireUsableForSpeech(ALICE, null))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 400, "voice-id-invalid"))
                .verify();
        verify(voices, never()).findById(any());
    }

    @Test
    void hidesAnotherUsersPrivateVoiceFromSpeech() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "bob",
                "workspace-b",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.requireUsableForSpeech(ALICE, voiceId))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 404, "voice-not-found"))
                .verify();
    }

    @Test
    void rejectsAnInactiveOwnedVoiceForSpeech() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_PENDING,
                CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.requireUsableForSpeech(ALICE, voiceId))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 409, "voice-not-active"))
                .verify();
    }

    @Test
    void rejectsAnActiveVoiceWithoutAProviderVoiceIdentifierForSpeech() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE,
                null)));

        StepVerifier.create(service.requireUsableForSpeech(ALICE, voiceId))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 409, "voice-provider-voice-missing"))
                .verify();
    }

    @Test
    void rejectsSpeechVoiceResolutionWithoutAnIdentity() {
        StepVerifier.create(service.requireUsableForSpeech(null, UUID.randomUUID()))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 401, "request-owner-missing"))
                .verify();
        verify(voices, never()).findById(any());
    }

    @Test
    void previewsAnActiveVoiceThroughTheProvider() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE)));
        when(provider.preview(
                        "workspace-a",
                        "qwen-audio-tts",
                        "provider-voice-1",
                        "试用一下这个音色。",
                        "ja"))
                .thenReturn(Mono.just(new VoiceProviderGateway.PreviewAudio("https://audio.example/preview.wav")));

        StepVerifier.create(service.preview(
                        ALICE,
                        voiceId,
                        new VoicePreviewRequest("ja", "试用一下这个音色。")))
                .assertNext(preview -> assertThat(preview.url()).isEqualTo("https://audio.example/preview.wav"))
                .verifyComplete();
    }

    @Test
    void rejectsPreviewTextLongerThanTheProviderLimit() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.preview(
                        ALICE,
                        voiceId,
                        new VoicePreviewRequest("zh", "试".repeat(201))))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 400, "voice-preview-text-too-long"))
                .verify();
        verify(provider, never()).preview(any(), any(), any(), any(), any());
    }

    @Test
    void updatesAnOwnedVoiceWithoutChangingItsProviderIdentity() {
        var voiceId = UUID.randomUUID();
        var existing = voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE);
        when(voices.findById(voiceId)).thenReturn(Mono.just(existing));
        when(voices.updateContent(any(VoiceProfile.class)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0, VoiceProfile.class)));

        StepVerifier.create(service.update(
                        ALICE,
                        voiceId,
                        new VoiceProfileUpdateRequest(
                                "新名称", null, null, Map.of("tone", "warm"))))
                .assertNext(voice -> {
                    assertThat(voice.name()).isEqualTo("新名称");
                    assertThat(voice.kind()).isEqualTo(existing.kind());
                    assertThat(voice.providerVoiceId()).isEqualTo(existing.providerVoiceId());
                    assertThat(voice.status()).isEqualTo(existing.status());
                    assertThat(voice.visibility()).isEqualTo(existing.visibility());
                    assertThat(voice.metadata()).containsEntry("tone", "warm");
                })
                .verifyComplete();
    }

    @Test
    void updatesAVoiceAcrossOwnershipForPlatformAdministration() {
        var voiceId = UUID.randomUUID();
        var existing = voice(
                voiceId,
                "bob",
                "workspace-b",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE);
        when(voices.findById(voiceId)).thenReturn(Mono.just(existing));
        when(voices.updateContent(any(VoiceProfile.class)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0, VoiceProfile.class)));

        StepVerifier.create(service.updateManaged(
                        voiceId,
                        new VoiceProfileUpdateRequest("平台名称", null, null, Map.of())))
                .assertNext(voice -> {
                    assertThat(voice.ownerId()).isEqualTo("bob");
                    assertThat(voice.workspaceId()).isEqualTo("workspace-b");
                    assertThat(voice.name()).isEqualTo("平台名称");
                    assertThat(voice.providerVoiceId()).isEqualTo(existing.providerVoiceId());
                })
                .verifyComplete();
    }

    @Test
    void rejectsUpdatesToADisabledVoice() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_DISABLED,
                CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.update(
                        ALICE,
                        voiceId,
                        new VoiceProfileUpdateRequest("新名称", null, null, Map.of())))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 409, "voice-disabled"))
                .verify();
        verify(voices, never()).updateContent(any());
    }

    @Test
    void rejectsUpdatesToAnArchivedVoice() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ARCHIVED,
                CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.update(
                        ALICE,
                        voiceId,
                        new VoiceProfileUpdateRequest("新名称", null, null, Map.of())))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 409, "voice-archived"))
                .verify();
        verify(voices, never()).updateContent(any());
    }

    @Test
    void archivesAnOwnedVoiceWithoutDeletingIt() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE)));
        var archived = voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ARCHIVED,
                CreationValues.VISIBILITY_PRIVATE);
        when(voices.archive(voiceId, "alice", "workspace-a", NOW))
                .thenReturn(Mono.just(archived));

        StepVerifier.create(service.archive(ALICE, voiceId))
                .assertNext(voice -> assertThat(voice.status())
                        .isEqualTo(CreationValues.VOICE_STATUS_ARCHIVED))
                .verifyComplete();
    }

    @Test
    void rejectsArchivingAnAlreadyArchivedVoice() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ARCHIVED,
                CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.archive(ALICE, voiceId))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 409, "voice-archived"))
                .verify();
        verify(voices, never()).archive(any(), any(), any(), any());
    }

    @Test
    void archivesAnyVoiceForPlatformAdministration() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "bob",
                "workspace-b",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE)));
        when(voices.archive(voiceId, "bob", "workspace-b", NOW)).thenReturn(Mono.just(voice(
                voiceId,
                "bob",
                "workspace-b",
                CreationValues.VOICE_STATUS_ARCHIVED,
                CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.archiveManaged(voiceId))
                .assertNext(voice -> {
                    assertThat(voice.ownerId()).isEqualTo("bob");
                    assertThat(voice.workspaceId()).isEqualTo("workspace-b");
                    assertThat(voice.status()).isEqualTo(CreationValues.VOICE_STATUS_ARCHIVED);
                })
                .verifyComplete();
    }

    @Test
    void deletesAnArchivedOwnedVoiceAfterProviderCleanup() {
        var voiceId = UUID.randomUUID();
        var archived = voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ARCHIVED,
                CreationValues.VISIBILITY_PRIVATE);
        when(voices.findById(voiceId)).thenReturn(Mono.just(archived));
        when(provider.delete("workspace-a", "provider-voice-1")).thenReturn(Mono.empty());
        when(voices.delete(voiceId)).thenReturn(Mono.just(true));

        StepVerifier.create(service.delete(ALICE, voiceId))
                .assertNext(voice -> assertThat(voice.id()).isEqualTo(voiceId))
                .verifyComplete();
    }

    @Test
    void rejectsDeletingAnActiveVoice() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.delete(ALICE, voiceId))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 409, "voice-delete-state-invalid"))
                .verify();
        verify(provider, never()).delete(any(), any());
        verify(voices, never()).delete(any());
    }

    @Test
    void createsAVerifiedSystemVoiceForAdministration() {
        when(voices.insert(any(VoiceProfile.class)))
                .thenAnswer(invocation -> Mono.just(invocation.getArgument(0, VoiceProfile.class)));
        var request = new VoiceProfileSystemCreateRequest(
                "官方女声",
                "qwen-audio-tts",
                "system-voice-1",
                "provider-license",
                Map.of(),
                null);

        StepVerifier.create(service.createSystem(request))
                .assertNext(voice -> {
                    assertThat(voice.ownerId()).isEqualTo(Voices.SYSTEM_OWNER_ID);
                    assertThat(voice.workspaceId()).isEqualTo(Voices.SYSTEM_WORKSPACE_ID);
                    assertThat(voice.kind()).isEqualTo(CreationValues.VOICE_KIND_SYSTEM);
                    assertThat(voice.provider()).isEqualTo(CreationValues.VOICE_PROVIDER_QWEN);
                    assertThat(voice.providerVoiceId()).isEqualTo("system-voice-1");
                    assertThat(voice.status()).isEqualTo(CreationValues.VOICE_STATUS_ACTIVE);
                    assertThat(voice.visibility()).isEqualTo(CreationValues.VISIBILITY_PUBLIC);
                    assertThat(voice.verifiedAt()).isEqualTo(NOW);
                })
                .verifyComplete();
    }

    @Test
    void publishesOnlyAnActiveVoice() {
        var voiceId = UUID.randomUUID();
        var active = voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE);
        var published = voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PUBLIC);
        when(voices.findById(voiceId)).thenReturn(Mono.just(active));
        when(voices.publish(voiceId, NOW)).thenReturn(Mono.just(published));

        StepVerifier.create(service.publish(voiceId))
                .assertNext(voice -> assertThat(voice.visibility())
                        .isEqualTo(CreationValues.VISIBILITY_PUBLIC))
                .verifyComplete();
    }

    @Test
    void refusesToPublishAnInactiveVoice() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_PENDING,
                CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.publish(voiceId))
                .expectErrorSatisfies(error -> assertApiError(
                        error, 409, "voice-not-active"))
                .verify();
        verify(voices, never()).publish(any(), any());
    }

    @Test
    void disablesAnyVoiceForAdministration() {
        var voiceId = UUID.randomUUID();
        when(voices.findById(voiceId)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE)));
        when(voices.disable(voiceId, NOW)).thenReturn(Mono.just(voice(
                voiceId,
                "alice",
                "workspace-a",
                CreationValues.VOICE_STATUS_DISABLED,
                CreationValues.VISIBILITY_PRIVATE)));

        StepVerifier.create(service.disable(voiceId))
                .assertNext(voice -> assertThat(voice.status())
                        .isEqualTo(CreationValues.VOICE_STATUS_DISABLED))
                .verifyComplete();
    }

    private static VoiceProfile voice(
            UUID id, String owner, String workspace, String status, String visibility) {
        return voice(id, owner, workspace, status, visibility, "provider-voice-1");
    }

    private static VoiceProfile voice(
            UUID id,
            String owner,
            String workspace,
            String status,
            String visibility,
            String providerVoiceId) {
        return new VoiceProfile(
                id,
                owner,
                workspace,
                "voice",
                CreationValues.VOICE_KIND_CLONED,
                CreationValues.VOICE_PROVIDER_QWEN,
                "qwen-audio-tts",
                providerVoiceId,
                status,
                visibility,
                null,
                "consent-1",
                null,
                Map.of(),
                NOW,
                NOW,
                NOW);
    }

    private static VoiceProfile sensitiveVoice(
            UUID id, String owner, String workspace, String visibility) {
        return new VoiceProfile(
                id,
                owner,
                workspace,
                "voice",
                CreationValues.VOICE_KIND_DESIGNED,
                CreationValues.VOICE_PROVIDER_QWEN,
                "qwen-audio-tts",
                "provider-voice-1",
                CreationValues.VOICE_STATUS_ACTIVE,
                visibility,
                UUID.randomUUID(),
                "consent-1",
                "calm narrator",
                Map.of(
                        "tone", "warm",
                        "credential", "secret",
                        "language", "ja",
                        "instruction", "温柔",
                        "sampleText", "こんにちは、これは音声テストです。",
                        "durationMs", 12000),
                NOW,
                NOW,
                NOW);
    }

    private static Asset audioAsset(UUID id) {
        return asset(id, "audio", "audio/wav");
    }

    private static Asset imageAsset(UUID id) {
        return asset(id, "image", "image/png");
    }

    private static Asset asset(UUID id, String kind, String contentType) {
        return new Asset(
                id,
                "alice",
                "workspace-a",
                kind,
                "upload",
                "file-1",
                null,
                null,
                "sample",
                null,
                null,
                Map.of(),
                contentType,
                1024L,
                null,
                null,
                null,
                List.of(),
                Map.of(),
                CreationValues.ASSET_STATUS_ACTIVE,
                NOW,
                NOW);
    }

    private static void assertApiError(Throwable error, int status, String code) {
        assertThat(error).isInstanceOfSatisfying(ApiException.class, api -> {
            assertThat(api.getStatusCode().value()).isEqualTo(status);
            assertThat(api.getCode()).isEqualTo(code);
        });
    }
}
