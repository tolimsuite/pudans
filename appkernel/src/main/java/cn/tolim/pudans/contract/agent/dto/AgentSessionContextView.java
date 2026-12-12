package cn.tolim.pudans.contract.agent.dto;

import java.util.List;
import java.util.UUID;

public record AgentSessionContextView(
        UUID modelId,
        String modelName,
        Integer contextWindow,
        long usedTokens,
        Double ratio,
        UUID lastRunId,
        List<AgentSessionContextPart> parts) {}
