package cn.tolim.pudans.contract.creation.dto;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public record SubjectUpsertRequest(
        String name,
        String description,
        String kind,
        UUID avatarAssetId,
        List<String> tags,
        Map<String, Object> metadata,
        String visibility) {}
