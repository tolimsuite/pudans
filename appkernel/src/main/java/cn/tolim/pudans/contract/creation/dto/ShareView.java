package cn.tolim.pudans.contract.creation.dto;

import java.time.Instant;
import java.util.UUID;

public record ShareView(
        UUID id,
        String resourceType,
        UUID resourceId,
        String title,
        String summary,
        Instant createdAt,
        Instant expiresAt,
        boolean revoked,
        boolean expired,
        long accessCount) {}
