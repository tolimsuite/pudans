package cn.tolim.pudans.contract.ai.dto;

import java.time.Instant;
import java.util.UUID;

public record AiCapabilityModelItem(
        UUID id,
        String logicalName,
        String displayName,
        String capability,
        String provider,
        String upstreamModelKey,
        String status,
        Instant updatedAt) {}
