package cn.tolim.pudans.core.creation.provider;

import cn.tolim.pudans.contract.creation.CreationValues;
import java.util.Map;
import java.util.UUID;
import reactor.core.publisher.Mono;

public interface VoiceProviderGateway {

    String QWEN_PROVIDER = CreationValues.VOICE_PROVIDER_QWEN;

    String provider();

    boolean configured();

    Mono<CreatedVoice> create(VoiceRegistration registration);

    Mono<Void> delete(String workspaceId, String providerVoiceId);

    Mono<PreviewAudio> preview(
            String workspaceId,
            String providerModelId,
            String providerVoiceId,
            String text,
            String language);

    record VoiceRegistration(
            String workspaceId,
            String name,
            String kind,
            UUID sourceAssetId,
            String consentReference,
            String designPrompt,
            Map<String, Object> metadata) {}

    record CreatedVoice(String providerModelId, String providerVoiceId) {}

    record PreviewAudio(String url) {}
}
