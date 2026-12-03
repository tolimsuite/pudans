package cn.tolim.pudans.contract.ai.dto;

import java.util.List;
import java.util.UUID;

public record AiChatCatalog(
        List<AiCatalogItem> answerModes,
        UUID defaultModelId,
        List<AiCatalogItem> reasoningLevels,
        List<AiModelCatalogItem> models,
        List<AiToolDescriptor> tools) {}
