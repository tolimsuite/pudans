package cn.tolim.pudans.contract.creation.dto;

import java.time.Instant;
import java.util.Map;

public record PublicShareView(
        String kind,
        String title,
        String prompt,
        String modelName,
        Map<String, Object> parameters,
        Instant createdAt,
        String authorName,
        PublicShareMedia media) {}
