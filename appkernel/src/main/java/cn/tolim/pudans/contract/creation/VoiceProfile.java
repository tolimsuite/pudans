package cn.tolim.pudans.contract.creation;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record VoiceProfile(
        UUID id,
        String ownerId,
        String workspaceId,
        String name,
        String kind,
        String provider,
        String providerModelId,
        String providerVoiceId,
        String status,
        String visibility,
        UUID sourceAssetId,
        String consentReference,
        String designPrompt,
        Map<String, Object> metadata,
        Instant createdAt,
        Instant updatedAt,
        Instant verifiedAt) {}
