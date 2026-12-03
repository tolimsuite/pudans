package cn.tolim.pudans.contract.creation.dto;

import java.util.List;

public record TemplateUpdateRequest(
        String title,
        String description,
        List<String> tags,
        String categoryKey) {}
