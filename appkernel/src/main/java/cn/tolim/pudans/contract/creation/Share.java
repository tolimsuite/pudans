package cn.tolim.pudans.contract.creation;

import java.time.Instant;
import java.util.UUID;

public record Share(
        UUID id,
        String tokenHash,
        String resourceType,
        UUID resourceId,
        String ownerId,
        String workspaceId,
        Instant createdAt,
        Instant expiresAt,
        Instant revokedAt,
        Instant lastAccessedAt,
        long accessCount) {}
