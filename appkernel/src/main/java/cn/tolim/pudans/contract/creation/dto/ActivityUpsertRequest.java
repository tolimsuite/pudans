package cn.tolim.pudans.contract.creation.dto;

import java.time.Instant;
import java.util.UUID;

public record ActivityUpsertRequest(
        String title,
        String description,
        String categoryKey,
        String rules,
        UUID coverAssetId,
        UUID templateId,
        Boolean official,
        Instant startsAt,
        Instant endsAt) {}
