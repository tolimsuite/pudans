package cn.tolim.pudans.contract.agent;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record AgentTemplate(
        UUID id,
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
        String status,
        int version,
        String billingMode,
        BigDecimal internalCost,
        Instant createdAt,
        Instant updatedAt) {

    public static final String KIND_SCRIPT = "script";
    public static final String KIND_PROMPT = "prompt";
    public static final String KIND_MODEL_PARAMS = "model_params";
    public static final String KIND_COMPOSITE = "composite";
    public static final String VISIBILITY_PRIVATE = "private";
    public static final String VISIBILITY_WORKSPACE = "workspace";
    public static final String STATUS_ACTIVE = "active";
    public static final String STATUS_ARCHIVED = "archived";
    public static final String BILLING_MODE_STANDARD = "STANDARD";
    public static final String BILLING_MODE_FREE = "FREE";
    public static final String BILLING_MODE_INTERNAL_SETTLEMENT = "INTERNAL_SETTLEMENT";
}
