package cn.tolim.pudans.core.ai.provider.tokenhub;

import cn.tolim.pudans.contract.ai.AiModelType;
import cn.tolim.pudans.core.ai.provider.AiProviderModel;
import cn.tolim.pudans.infra.contract.utils.JsonUtils;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

final class TokenHubCatalog {

    private static final String SOURCE = "provider-documented";

    private static final String RESOURCE = "/ai/tokenhub-models.json";

    private static final List<AiProviderModel> MODELS = load();

    private TokenHubCatalog() {}

    // 官方清单包含接口未返回的多模态、上下文与任务类型。
    static List<AiProviderModel> documentedModels() {
        return MODELS;
    }

    private static List<AiProviderModel> load() {
        try (InputStream stream = TokenHubCatalog.class.getResourceAsStream(RESOURCE)) {
            if (stream == null) {
                throw new IllegalStateException("缺少 TokenHub 官方模型目录资源：" + RESOURCE);
            }
            var root = JsonUtils.mapper().readTree(stream);
            var models = new ArrayList<AiProviderModel>();
            for (var node : root.path("models")) {
                var model = model(node);
                if (model != null) {
                    models.add(model);
                }
            }
            return List.copyOf(models);
        } catch (IOException error) {
            throw new IllegalStateException("读取 TokenHub 官方模型目录失败。", error);
        }
    }

    private static AiProviderModel model(JsonNode node) {
        var modelId = text(node, "modelId");
        if (modelId == null) {
            return null;
        }
        var type = AiModelType.find(text(node, "modelType")).orElse(AiModelType.UNKNOWN);
        var retired = node.path("retired").asBoolean(false);
        var catalog = new LinkedHashMap<String, Object>();
        catalog.put("provider", TokenHubProvider.PROVIDER);
        catalog.put("model", modelId);
        catalog.put("source", SOURCE);
        putText(catalog, node, "description");
        putNumber(catalog, node, "maxInputTokens");
        putNumber(catalog, node, "defaultConcurrency");
        putNumber(catalog, node, "outputDimension");
        putStrings(catalog, node, "taskTypes");
        putStrings(catalog, node, "aliases");
        if (retired) {
            catalog.put("retired", true);
            catalog.put("enabled", false);
            catalog.put("adaptationStatus", "RETIRED");
        }
        return new AiProviderModel(
                modelId,
                text(node, "displayName") == null ? modelId : text(node, "displayName"),
                type,
                SOURCE,
                integer(node, "contextWindow"),
                integer(node, "maxOutputTokens"),
                strings(node, "inputModalities"),
                strings(node, "outputModalities"),
                strings(node, "features"),
                Map.of(),
                Map.copyOf(catalog));
    }

    private static String text(JsonNode node, String field) {
        var value = node.path(field);
        if (!value.isTextual() || value.asText().isBlank()) {
            return null;
        }
        return value.asText().trim();
    }

    private static Integer integer(JsonNode node, String field) {
        var value = node.path(field);
        return value.isNumber() && value.asInt() > 0 ? value.asInt() : null;
    }

    private static List<String> strings(JsonNode node, String field) {
        var values = node.path(field);
        if (!values.isArray()) {
            return List.of();
        }
        var result = new ArrayList<String>();
        for (var item : values) {
            if (item.isTextual() && !item.asText().isBlank()) {
                result.add(item.asText().trim());
            }
        }
        return List.copyOf(result);
    }

    private static void putText(Map<String, Object> target, JsonNode node, String field) {
        var value = text(node, field);
        if (value != null) {
            target.put(field, value);
        }
    }

    private static void putNumber(Map<String, Object> target, JsonNode node, String field) {
        var value = integer(node, field);
        if (value != null) {
            target.put(field, value);
        }
    }

    private static void putStrings(Map<String, Object> target, JsonNode node, String field) {
        var values = strings(node, field);
        if (!values.isEmpty()) {
            target.put(field, values);
        }
    }
}
