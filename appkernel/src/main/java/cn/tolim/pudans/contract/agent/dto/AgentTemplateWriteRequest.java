package cn.tolim.pudans.contract.agent.dto;

import java.util.Map;
import java.util.UUID;

public record AgentTemplateWriteRequest(
        String name,
        String description,
        String kind,
        String prompt,
        String code,
        Map<String, Object> modelSettings,
        String environmentType,
        UUID sourceRunId,
        String visibility,
        Integer version) {}
