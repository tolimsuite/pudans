package cn.tolim.pudans.core.agent.runtime;

import java.util.List;
import java.util.Set;
import java.util.UUID;

public record AgentRunContext(
        UUID runId,
        UUID sessionId,
        String ownerId,
        String workspaceId,
        UUID modelId,
        String answerMode,
        String reasoning,
        List<String> toolIds,
        Set<String> roles,
        String prompt,
        Double temperature,
        Integer maxOutputTokens,
        String projectContext,
        List<AgentAttachment> attachments,
        AgentSkill skill) {

    public static final double DEFAULT_TEMPERATURE = 0.7;

    public static final int DEFAULT_MAX_OUTPUT_TOKENS = 4096;

    public AgentRunContext {
        toolIds = toolIds == null ? List.of() : List.copyOf(toolIds);
        roles = roles == null ? Set.of() : Set.copyOf(roles);
        temperature = temperature == null
                ? DEFAULT_TEMPERATURE
                : Math.max(0, Math.min(2, temperature));
        maxOutputTokens = maxOutputTokens == null
                ? DEFAULT_MAX_OUTPUT_TOKENS
                : Math.max(1, maxOutputTokens);
        projectContext = projectContext == null ? "" : projectContext;
        attachments = attachments == null ? List.of() : List.copyOf(attachments);
    }

    // 输出上限不得超过模型声明的上限，避免按模型最大值预扣费用。
    public int effectiveMaxOutputTokens(Integer modelMaximum) {
        return modelMaximum == null || modelMaximum <= 0
                ? maxOutputTokens
                : Math.min(maxOutputTokens, modelMaximum);
    }
}
