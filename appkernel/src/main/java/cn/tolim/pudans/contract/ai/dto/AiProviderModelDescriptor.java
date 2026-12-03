package cn.tolim.pudans.contract.ai.dto;

import java.util.List;
import java.util.Map;

public record AiProviderModelDescriptor(
        String provider,
        String providerDisplayName,
        String modelId,
        String displayName,
        String description,
        String modelType,
        String source,
        boolean enabled,
        String adaptationStatus,
        Integer contextWindow,
        Integer maxOutputTokens,
        List<String> inputModalities,
        List<String> outputModalities,
        List<String> features,
        Map<String, Object> parameterSchema,
        Map<String, Object> catalog) {

    public AiProviderModelDescriptor {
        inputModalities = inputModalities == null ? List.of() : List.copyOf(inputModalities);
        outputModalities = outputModalities == null ? List.of() : List.copyOf(outputModalities);
        features = features == null ? List.of() : List.copyOf(features);
        parameterSchema = parameterSchema == null ? Map.of() : Map.copyOf(parameterSchema);
        catalog = catalog == null ? Map.of() : Map.copyOf(catalog);
    }
}
