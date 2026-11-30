package cn.tolim.pudans.core.creation.provider;

import cn.tolim.pudans.contract.creation.GenerationTask;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import reactor.core.publisher.Mono;

public interface GenerationModelCatalog {

    // 由 P1 模型配置提供真实模型、渠道和供应商映射。
    Mono<GenerationModelProfile> resolve(UUID modelId);

    // 生成链路按当前媒体类型解析，目录端仍可使用全量能力视图。
    default Mono<GenerationModelProfile> resolve(
            UUID modelId, GenerationTask.MediaType mediaType) {
        return resolve(modelId);
    }

    Mono<Map<String, Object>> parameterSchema(UUID modelId);

    // 参数和提示词校验由模型 schema 负责，P2 不复制规则。
    Mono<Void> validate(
            GenerationModelProfile profile,
            GenerationTask.MediaType mediaType,
            GenerationTask.Operation operation,
            String prompt,
            Map<String, Object> settings,
            List<String> inputAssetIds);

    // 未显式选择的参数由模型能力矩阵补齐最低成本默认值。
    default Map<String, Object> normalize(
            GenerationModelProfile profile,
            GenerationTask.MediaType mediaType,
            Map<String, Object> settings) {
        return settings;
    }
}
