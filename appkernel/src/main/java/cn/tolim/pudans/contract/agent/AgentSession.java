package cn.tolim.pudans.contract.agent;

import java.time.Instant;
import java.util.UUID;

public record AgentSession(
        UUID id,
        String ownerId,
        String workspaceId,
        String title,
        String profile,
        UUID defaultModelId,
        UUID projectId,
        String status,
        String lastRunStatus,
        Instant pinnedAt,
        Instant lastMessageAt,
        Instant createdAt,
        Instant updatedAt) {}
