package cn.tolim.pudans.contract.agent;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AgentProject(
        UUID id,
        String ownerId,
        String workspaceId,
        String name,
        String description,
        List<UUID> assetIds,
        String status,
        Instant createdAt,
        Instant updatedAt) {}
