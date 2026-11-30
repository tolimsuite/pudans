package cn.tolim.pudans.contract.creation;

import java.time.Instant;
import java.util.UUID;

public record Activity(
        UUID id,
        String ownerId,
        String workspaceId,
        String title,
        String description,
        String categoryKey,
        String rules,
        UUID coverAssetId,
        UUID templateId,
        String status,
        String visibility,
        boolean official,
        Instant startsAt,
        Instant endsAt,
        Instant createdAt,
        Instant updatedAt) {}
