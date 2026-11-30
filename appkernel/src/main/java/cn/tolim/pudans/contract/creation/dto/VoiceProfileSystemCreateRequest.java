package cn.tolim.pudans.contract.creation.dto;

import java.util.Map;

public record VoiceProfileSystemCreateRequest(
        String name,
        String providerModelId,
        String providerVoiceId,
        String consentReference,
        Map<String, Object> metadata,
        String visibility) {}
