package cn.tolim.pudans.contract.agent.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record AgentTemplateReuseDraft(
        UUID sourceTemplateId,
        String ownerId,
        String workspaceId,
        String name,
        String description,
        String kind,
        String prompt,
        String code,
        Map<String, Object> modelSettings,
        String environmentType,
        UUID sourceRunId,
        String visibility,
        int sourceVersion,
        String billingMode,
        BigDecimal internalCost,
        Instant reusedAt) {}
