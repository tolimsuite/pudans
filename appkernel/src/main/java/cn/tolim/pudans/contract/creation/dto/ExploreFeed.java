package cn.tolim.pudans.contract.creation.dto;

import java.time.Instant;
import java.util.List;

public record ExploreFeed(
        List<ExploreItem> items,
        String nextCursor,
        int limit,
        String emptyState,
        Instant generatedAt) {}
