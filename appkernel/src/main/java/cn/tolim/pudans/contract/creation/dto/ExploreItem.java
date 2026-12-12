package cn.tolim.pudans.contract.creation.dto;

import java.time.Instant;
import java.util.UUID;

public record ExploreItem(
        UUID assetId,
        UUID workId,
        String kind,
        String status,
        String title,
        String authorName,
        String playbackUrl,
        String thumbnailUrl,
        Integer width,
        Integer height,
        Long durationMs,
        String prompt,
        UUID modelId,
        String model,
        String aspectRatio,
        String resolution,
        Instant createdAt,
        String ownerId,
        long viewCount,
        long likeCount,
        boolean liked,
        boolean favorited) {}
