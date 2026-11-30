package cn.tolim.pudans.contract.ai.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record AiModelCapability(
        UUID id,
        String modelId,
        String displayName,
        String description,
        String provider,
        String adaptationStatus,
        Boolean enabled,
        String source,
        Instant verifiedAt,
        List<String> mediaTypes,
        List<String> supportedModes,
        boolean audioSupported,
        boolean frameSupported,
        List<MediaCapability> media,
        String pricingMode,
        String pricingUnit) {

    public record MediaCapability(
            String mediaType,
            List<String> supportedModes,
            List<Map<String, Object>> parameters,
            Map<String, Object> defaults,
            Map<String, Object> limits,
            boolean audioSupported,
            boolean frameSupported,
            Integer durationMin,
            Integer durationMax,
            List<String> resolutions,
            Integer referenceMin,
            Integer referenceMax) {}
}
