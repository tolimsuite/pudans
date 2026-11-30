package cn.tolim.pudans.contract.creation.dto;

import java.util.Map;
import java.util.UUID;

public record VoiceProfileCreateRequest(
        String name,
        String kind,
        UUID sourceAssetId,
        String consentReference,
        String designPrompt,
        Map<String, Object> metadata) {}
