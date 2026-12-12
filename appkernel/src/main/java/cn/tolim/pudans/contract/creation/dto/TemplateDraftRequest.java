package cn.tolim.pudans.contract.creation.dto;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public record TemplateDraftRequest(
        UUID generationTaskId,
        UUID resultAssetId,
        String title,
        String description,
        List<String> tags,
        Map<String, Object> parameterSchema,
        String categoryKey,
        String visibility) {

    public TemplateDraftRequest(
            UUID generationTaskId,
            UUID resultAssetId,
            String title,
            String description,
            List<String> tags,
            Map<String, Object> parameterSchema,
            String categoryKey) {
        this(generationTaskId, resultAssetId, title, description, tags, parameterSchema, categoryKey, null);
    }
}
