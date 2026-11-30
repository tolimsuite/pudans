package cn.tolim.pudans.core.agent.tool;

import java.util.Set;
import java.util.UUID;

public record AgentToolContext(
        UUID runId,
        UUID sessionId,
        String ownerId,
        String workspaceId,
        Set<String> roles) {

    public AgentToolContext {
        roles = roles == null ? Set.of() : Set.copyOf(roles);
    }
}
