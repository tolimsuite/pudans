package cn.tolim.pudans.contract.ai.dto;

import java.time.Instant;

public record AiCapabilityDescriptor(
        String key,
        String label,
        String description,
        String source,
        boolean enabled,
        int modelCount,
        Instant updatedAt) {}
