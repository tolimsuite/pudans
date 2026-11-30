package cn.tolim.pudans.contract.creation.dto;

import java.util.Map;

public record VoiceProfileUpdateRequest(
        String name,
        String consentReference,
        String designPrompt,
        Map<String, Object> metadata) {}
