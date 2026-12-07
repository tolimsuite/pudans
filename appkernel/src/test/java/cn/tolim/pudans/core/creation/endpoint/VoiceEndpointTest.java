package cn.tolim.pudans.core.creation.endpoint;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.contract.creation.VoiceProfile;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileCreateRequest;
import cn.tolim.pudans.contract.creation.dto.VoiceProfilePage;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileSystemCreateRequest;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileUpdateRequest;
import cn.tolim.pudans.contract.creation.dto.VoicePreviewRequest;
import cn.tolim.pudans.core.creation.content.Voices;
import cn.tolim.pudans.core.creation.provider.VoiceProviderGateway;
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
class VoiceEndpointTest {

    private static final Instant NOW = Instant.parse("2026-11-27T08:00:00Z");

    private static final RequestIdentity ALICE = new RequestIdentity("alice", "workspace-a");

    @Mock
    Voices voices;

    @Mock
    ReactiveRequestIdentity identity;

    @Mock
    CreationAudit audits;

    private WebTestClient client;

    @BeforeEach
    void setUp() {
        var endpoint = new VoiceEndpoint(voices, identity, audits);
        client = WebTestClient.bindToRouterFunction(endpoint.endpoint()).build();
        lenient().when(audits.record(any(), any(), any(), any(), anyMap())).thenReturn(Mono.empty());
    }

    @Test
    void listsTheCurrentUsersVoices() {
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(voices.mine(ALICE, null, null))
                .thenReturn(Mono.just(new VoiceProfilePage(
                        List.of(), null, 20, "暂无音色。", NOW)));

        client.get()
                .uri("/voices/-/mine")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.emptyState")
                .isEqualTo("暂无音色。");
    }

    @Test
    void listsPublicVoicesWithoutResolvingAUserForAdministrativeScope() {
        when(voices.publicVoices(null, null))
                .thenReturn(Mono.just(new VoiceProfilePage(
                        List.of(), null, 20, "暂无公开音色。", NOW)));

        client.get()
                .uri("/voices/-/public")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.items")
                .isArray();
    }

    @Test
    void listsEveryVoiceForAdministration() {
        when(voices.all(null, null))
                .thenReturn(Mono.just(new VoiceProfilePage(
                        List.of(), null, 20, "暂无音色。", NOW)));

        client.get()
                .uri("/voices/-/all")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.items")
                .isArray();
    }

    @Test
    void viewsAVoice() {
        var voiceId = UUID.randomUUID();
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(voices.view(ALICE, voiceId)).thenReturn(Mono.just(voice(voiceId)));

        client.get()
                .uri("/voices/{id}/view", voiceId)
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.id")
                .isEqualTo(voiceId.toString());
    }

    @Test
    void previewsAVoiceWithARealTtsUrl() {
        var voiceId = UUID.randomUUID();
        var request = new VoicePreviewRequest("zh", "你好，这是一段语音试听。");
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(voices.preview(ALICE, voiceId, request))
                .thenReturn(Mono.just(new VoiceProviderGateway.PreviewAudio("https://audio.example/preview.wav")));

        client.post()
                .uri("/voices/{id}/preview", voiceId)
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(request)
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.url")
                .isEqualTo("https://audio.example/preview.wav");
    }

    @Test
    void createsAVoiceAndRecordsAnAudit() {
        var request = new VoiceProfileCreateRequest(
                "音色",
                CreationValues.VOICE_KIND_DESIGNED,
                null,
                null,
                "温和女声",
                Map.of());
        var created = voice(UUID.randomUUID());
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(voices.create(ALICE, request)).thenReturn(Mono.just(created));

        client.post()
                .uri("/voices/-/create")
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
                eq("CREATE_VOICE"),
                eq("VoiceProfile"),
                eq(created.id().toString()),
                anyMap());
    }

    @Test
    void updatesAVoiceAndRecordsAnAudit() {
        var voiceId = UUID.randomUUID();
        var request = new VoiceProfileUpdateRequest("新名称", null, null, Map.of());
        var updated = voice(voiceId);
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(voices.update(ALICE, voiceId, request)).thenReturn(Mono.just(updated));

        client.put()
                .uri("/voices/{id}", voiceId)
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(request)
                .exchange()
                .expectStatus()
                .isOk();

        verify(audits).record(
                any(),
                eq("UPDATE_VOICE"),
                eq("VoiceProfile"),
                eq(voiceId.toString()),
                anyMap());
    }

    @Test
    void updatesAnyVoiceForAdministrationAndRecordsAnAudit() {
        var voiceId = UUID.randomUUID();
        var request = new VoiceProfileUpdateRequest("平台名称", null, null, Map.of());
        var updated = voice(voiceId);
        when(voices.updateManaged(voiceId, request)).thenReturn(Mono.just(updated));

        client.put()
                .uri("/voices/{id}/manage", voiceId)
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(request)
                .exchange()
                .expectStatus()
                .isOk();

        verify(audits).record(
                any(),
                eq("UPDATE_MANAGED_VOICE"),
                eq("VoiceProfile"),
                eq(voiceId.toString()),
                anyMap());
    }

    @Test
    void archivesAVoiceAndRecordsAnAudit() {
        var voiceId = UUID.randomUUID();
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(voices.archive(ALICE, voiceId)).thenReturn(Mono.just(voice(voiceId)));

        client.post()
                .uri("/voices/{id}/archive", voiceId)
                .exchange()
                .expectStatus()
                .isOk();

        verify(audits).record(
                any(),
                eq("ARCHIVE_VOICE"),
                eq("VoiceProfile"),
                eq(voiceId.toString()),
                anyMap());
    }

    @Test
    void archivesAnyVoiceForAdministrationAndRecordsAnAudit() {
        var voiceId = UUID.randomUUID();
        when(voices.archiveManaged(voiceId)).thenReturn(Mono.just(voice(voiceId)));

        client.post()
                .uri("/voices/{id}/manage/archive", voiceId)
                .exchange()
                .expectStatus()
                .isOk();

        verify(audits).record(
                any(),
                eq("ARCHIVE_MANAGED_VOICE"),
                eq("VoiceProfile"),
                eq(voiceId.toString()),
                anyMap());
    }

    @Test
    void deletesAnOwnedVoiceAndRecordsAnAudit() {
        var voiceId = UUID.randomUUID();
        when(identity.resolve(any())).thenReturn(Mono.just(ALICE));
        when(voices.delete(ALICE, voiceId)).thenReturn(Mono.just(voice(voiceId)));

        client.delete()
                .uri("/voices/{id}", voiceId)
                .exchange()
                .expectStatus()
                .isNoContent();

        verify(audits).record(
                any(),
                eq("DELETE_VOICE"),
                eq("VoiceProfile"),
                eq(voiceId.toString()),
                anyMap());
    }

    @Test
    void deletesAnyVoiceForAdministrationAndRecordsAnAudit() {
        var voiceId = UUID.randomUUID();
        when(voices.deleteManaged(voiceId)).thenReturn(Mono.just(voice(voiceId)));

        client.delete()
                .uri("/voices/{id}/manage", voiceId)
                .exchange()
                .expectStatus()
                .isNoContent();

        verify(audits).record(
                any(),
                eq("DELETE_MANAGED_VOICE"),
                eq("VoiceProfile"),
                eq(voiceId.toString()),
                anyMap());
    }

    @Test
    void createsASystemVoiceAndRecordsAnAudit() {
        var request = new VoiceProfileSystemCreateRequest(
                "官方音色",
                "qwen-audio-tts",
                "system-voice-1",
                null,
                Map.of(),
                null);
        var created = voice(UUID.randomUUID());
        when(voices.createSystem(request)).thenReturn(Mono.just(created));

        client.post()
                .uri("/voices/-/create-system")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(request)
                .exchange()
                .expectStatus()
                .isCreated();

        verify(audits).record(
                any(),
                eq("CREATE_SYSTEM_VOICE"),
                eq("VoiceProfile"),
                eq(created.id().toString()),
                anyMap());
    }

    @Test
    void publishesAVoiceAndRecordsAnAudit() {
        var voiceId = UUID.randomUUID();
        when(voices.publish(voiceId)).thenReturn(Mono.just(voice(voiceId)));

        client.post()
                .uri("/voices/{id}/publish", voiceId)
                .exchange()
                .expectStatus()
                .isOk();

        verify(audits).record(
                any(),
                eq("PUBLISH_VOICE"),
                eq("VoiceProfile"),
                eq(voiceId.toString()),
                anyMap());
    }

    @Test
    void disablesAVoiceAndRecordsAnAudit() {
        var voiceId = UUID.randomUUID();
        when(voices.disable(voiceId)).thenReturn(Mono.just(voice(voiceId)));

        client.post()
                .uri("/voices/{id}/disable", voiceId)
                .exchange()
                .expectStatus()
                .isOk();

        verify(audits).record(
                any(),
                eq("DISABLE_VOICE"),
                eq("VoiceProfile"),
                eq(voiceId.toString()),
                anyMap());
    }

    private static VoiceProfile voice(UUID id) {
        return new VoiceProfile(
                id,
                "alice",
                "workspace-a",
                "音色",
                CreationValues.VOICE_KIND_CLONED,
                CreationValues.VOICE_PROVIDER_QWEN,
                "qwen-audio-tts",
                "provider-voice-1",
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE,
                null,
                "consent-1",
                null,
                Map.of(),
                NOW,
                NOW,
                NOW);
    }
}
