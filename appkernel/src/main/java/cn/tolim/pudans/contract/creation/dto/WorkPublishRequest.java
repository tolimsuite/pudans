package cn.tolim.pudans.contract.creation.dto;

import java.util.List;
import java.util.UUID;

public record WorkPublishRequest(
        UUID generationTaskId,
        UUID resultAssetId,
        String title,
        String description,
        String categoryKey,
        List<String> tags) {}
