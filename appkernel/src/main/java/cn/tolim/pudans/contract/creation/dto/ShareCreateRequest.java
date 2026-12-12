package cn.tolim.pudans.contract.creation.dto;

import java.util.UUID;

public record ShareCreateRequest(
        String resourceType,
        UUID resourceId,
        Integer ttlHours) {}
