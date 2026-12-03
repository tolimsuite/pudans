package cn.tolim.pudans.core.ai.provider.minimax;

import cn.tolim.pudans.contract.ai.AiModelType;
import cn.tolim.pudans.core.ai.provider.AiProviderModel;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

final class MiniMaxCatalog {

    private static final String SOURCE = "provider-documented";

    private static final String ACTIVE_CHAT_MODEL = "MiniMax-M3.1-Flash";

    private static final Set<String> ACTIVE_VIDEO_MODELS = Set.of(
            "minimax-h3",
            "minimax-h3-highspeed",
            "minimax-h3-lite",
            "minimax-h3-max");

    private static final Set<String> ACTIVE_IMAGE_MODELS = Set.of(
            "minimax-h3-image",
            "minimax-h3-image-highspeed");

    private static final List<String> VIDEO_RATIOS =
            List.of("adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16");

    private static final List<String> IMAGE_RESOLUTIONS = List.of("1K", "2K", "4K");

    private static final List<String> IMAGE_RATIOS = List.of(
            "auto", "1:1", "16:9", "4:3", "3:2", "2:3", "3:4", "9:16", "21:9");

    private static final List<AiProviderModel> LANGUAGE_MODELS = List.of(
            language(
                    "MiniMax-M3.1-Flash",
                    "MiniMax M3.1 Flash",
                    "原生多模态、1M 上下文的 Frontier Coding 模型，思考深度可调。",
                    "reasoning,tools,vision",
                    "text,image,video",
                    "text",
                    1_000_000,
                    524_288),
            language(
                    "MiniMax-M3",
                    "MiniMax M3",
                    "面向 Agent 推理、工具调用、代码、多模态输入和长上下文任务。",
                    "reasoning,tools,vision",
                    "text,image,video",
                    "text",
                    1_000_000,
                    524_288),
            language(
                    "MiniMax-M2.7",
                    "MiniMax M2.7",
                    "开启模型的自我迭代，面向 Agent 与复杂任务。",
                    "",
                    "",
                    "",
                    null,
                    null),
            language(
                    "MiniMax-M2.7-highspeed",
                    "MiniMax M2.7 高速版",
                    "MiniMax-M2.7 的高速版本。",
                    "",
                    "",
                    "",
                    null,
                    null),
            language(
                    "MiniMax-M2.5",
                    "MiniMax M2.5",
                    "在编程、工具调用、搜索和办公场景达到行业 SOTA。",
                    "",
                    "",
                    "",
                    null,
                    null),
            language(
                    "MiniMax-M2.5-highspeed",
                    "MiniMax M2.5 高速版",
                    "MiniMax-M2.5 的高速版本。",
                    "",
                    "",
                    "",
                    null,
                    null),
            language(
                    "MiniMax-M2.1",
                    "MiniMax M2.1",
                    "多语言编程专家，全面升级复杂编程体验。",
                    "",
                    "",
                    "",
                    null,
                    null),
            language(
                    "MiniMax-M2.1-highspeed",
                    "MiniMax M2.1 高速版",
                    "MiniMax-M2.1 的高速版本。",
                    "",
                    "",
                    "",
                    null,
                    null),
            language(
                    "MiniMax-M2",
                    "MiniMax M2",
                    "专为高效编码与 Agent 工作流打造。",
                    "",
                    "",
                    "",
                    null,
                    null));

    private static final List<AiProviderModel> MEDIA_MODELS = List.of(
            model(
                    "MiniMax-H3",
                    "MiniMax H3",
                    "多模态视频生成，支持文生、图生、首尾帧与参考素材，输出 768P 或 2K。",
                    AiModelType.VIDEO,
                    "text,image,video,audio",
                    "video",
                    "video-generation"),
            model(
                    "MiniMax-H3-Highspeed",
                    "MiniMax H3 高速版",
                    "视频生成高速版本，兼顾质量与速度，输出 480P 或 768P。",
                    AiModelType.VIDEO,
                    "text,image,video,audio",
                    "video",
                    "video-generation"),
            model(
                    "MiniMax-H3-Lite",
                    "MiniMax H3 轻量版",
                    "轻量视频生成模型，输出 480P 或 768P。",
                    AiModelType.VIDEO,
                    "text,image,video,audio",
                    "video",
                    "video-generation"),
            model(
                    "MiniMax-H3-Max",
                    "MiniMax H3 极速版",
                    "强调生成速度的视频模型，输出 480P 或 768P。",
                    AiModelType.VIDEO,
                    "text,image,video,audio",
                    "video",
                    "video-generation"),
            model(
                    "MiniMax-Hailuo-2.3",
                    "MiniMax Hailuo 2.3",
                    "视频生成模型，支持文生与图生视频。",
                    AiModelType.VIDEO,
                    "text,image",
                    "video",
                    "video-generation"),
            model(
                    "MiniMax-Hailuo-2.3-Fast",
                    "MiniMax Hailuo 2.3 Fast",
                    "快速图生视频模型。",
                    AiModelType.VIDEO,
                    "text,image",
                    "video",
                    "video-generation"),
            model(
                    "MiniMax-Hailuo-02",
                    "MiniMax Hailuo 02",
                    "视频生成模型，支持 1080P 输出。",
                    AiModelType.VIDEO,
                    "text,image",
                    "video",
                    "video-generation"),
            model(
                    "MiniMax-H3-Image",
                    "MiniMax H3 Image",
                    "图片生成与编辑，支持 1 到 16 张参考图。",
                    AiModelType.IMAGE,
                    "text,image",
                    "image",
                    "image-generation"),
            model(
                    "MiniMax-H3-Image-Highspeed",
                    "MiniMax H3 Image 高速版",
                    "图片生成与编辑的高速版本。",
                    AiModelType.IMAGE,
                    "text,image",
                    "image",
                    "image-generation"),
            model(
                    "image-01",
                    "MiniMax Image 01",
                    "文生图与图生图图片生成模型。",
                    AiModelType.IMAGE,
                    "text,image",
                    "image",
                    "image-generation"),
            model(
                    "image-01-live",
                    "MiniMax Image 01 Live",
                    "支持文生图与画风设置。",
                    AiModelType.IMAGE,
                    "text,image",
                    "image",
                    "image-generation"),
            model(
                    "speech-2.8-hd",
                    "MiniMax Speech 2.8 HD",
                    "语音合成 HD 模型，情绪渲染融合语气词。",
                    AiModelType.AUDIO,
                    "text",
                    "audio",
                    "audio-generation"),
            model(
                    "speech-2.8-turbo",
                    "MiniMax Speech 2.8 Turbo",
                    "语音合成 Turbo 模型，生成速度更快、音质更自然。",
                    AiModelType.AUDIO,
                    "text",
                    "audio",
                    "audio-generation"),
            model(
                    "speech-2.6-hd",
                    "MiniMax Speech 2.6 HD",
                    "语音合成 HD 模型，韵律与音质表现出色。",
                    AiModelType.AUDIO,
                    "text",
                    "audio",
                    "audio-generation"),
            model(
                    "speech-2.6-turbo",
                    "MiniMax Speech 2.6 Turbo",
                    "语音合成 Turbo 模型，低时延、响应灵敏。",
                    AiModelType.AUDIO,
                    "text",
                    "audio",
                    "audio-generation"),
            model(
                    "speech-02-hd",
                    "MiniMax Speech 02 HD",
                    "语音合成 HD 模型，韵律稳定、复刻相似度高。",
                    AiModelType.AUDIO,
                    "text",
                    "audio",
                    "audio-generation"),
            model(
                    "speech-02-turbo",
                    "MiniMax Speech 02 Turbo",
                    "语音合成 Turbo 模型，小语种能力增强。",
                    AiModelType.AUDIO,
                    "text",
                    "audio",
                    "audio-generation"),
            model(
                    "speech-01-hd",
                    "MiniMax Speech 01 HD",
                    "第一代语音合成 HD 模型。",
                    AiModelType.AUDIO,
                    "text",
                    "audio",
                    "audio-generation"),
            model(
                    "speech-01-turbo",
                    "MiniMax Speech 01 Turbo",
                    "第一代语音合成 Turbo 模型。",
                    AiModelType.AUDIO,
                    "text",
                    "audio",
                    "audio-generation"),
            model(
                    "asr-1.0",
                    "MiniMax ASR 1.0",
                    "语音识别模型，支持多语言转写与时间戳。",
                    AiModelType.AUDIO,
                    "audio",
                    "text",
                    "asr"));

    private MiniMaxCatalog() {}

    // 目录接口只返回能力矩阵中启用的模型。
    static List<AiProviderModel> documentedModels() {
        return Stream.concat(LANGUAGE_MODELS.stream(), MEDIA_MODELS.stream())
                .filter(MiniMaxCatalog::available)
                .toList();
    }

    // 发现结果与文档目录共用同一启用判定，退役模型不进入渠道。
    static boolean available(AiProviderModel model) {
        return !Boolean.FALSE.equals(model.catalog().get("enabled"));
    }

    // 模型列表接口只返回语言模型，媒体模型按官方模型清单补充。
    static List<AiProviderModel> mediaModels() {
        return MEDIA_MODELS;
    }

    // 用文档元数据补全模型列表返回的语言模型。
    static AiProviderModel enrich(AiProviderModel model) {
        var metadata = documented(model.modelId());
        if (metadata == null) {
            return excluded(model) ? excluded(model, "模型未在统一能力矩阵中声明。") : model;
        }
        var catalog = new LinkedHashMap<String, Object>();
        catalog.putAll(metadata.catalog());
        catalog.putAll(model.catalog());
        for (var key : List.of("enabled", "adaptationStatus", "retired")) {
            if (metadata.catalog().containsKey(key)) {
                catalog.put(key, metadata.catalog().get(key));
            }
        }
        return new AiProviderModel(
                model.modelId(),
                metadata.displayName(),
                metadata.modelType(),
                model.source(),
                metadata.contextWindow(),
                metadata.maxOutputTokens(),
                metadata.inputModalities(),
                metadata.outputModalities(),
                metadata.features(),
                metadata.parameterSchema(),
                Map.copyOf(catalog));
    }

    // 文档清单是能力矩阵的唯一来源，匹配时忽略模型标识大小写。
    private static AiProviderModel documented(String modelId) {
        for (var model : LANGUAGE_MODELS) {
            if (model.modelId().equalsIgnoreCase(modelId)) {
                return model;
            }
        }
        for (var model : MEDIA_MODELS) {
            if (model.modelId().equalsIgnoreCase(modelId)) {
                return model;
            }
        }
        return null;
    }

    // 未在能力矩阵声明的媒体模型和全部语音模型不进入可用目录。
    private static boolean excluded(AiProviderModel model) {
        var modelId = model.modelId().toLowerCase(Locale.ROOT);
        if (model.modelType() == AiModelType.AUDIO) {
            return true;
        }
        if (model.modelType() == AiModelType.VIDEO) {
            return !ACTIVE_VIDEO_MODELS.contains(modelId);
        }
        if (model.modelType() == AiModelType.IMAGE) {
            return !ACTIVE_IMAGE_MODELS.contains(modelId);
        }
        return model.modelType() == AiModelType.CHAT;
    }

    // 附加退役原因与状态，控制台可直接解释模型为何不可用。
    private static AiProviderModel excluded(AiProviderModel model, String reason) {
        var catalog = new LinkedHashMap<String, Object>();
        catalog.putAll(model.catalog());
        catalog.put("enabled", false);
        catalog.put("retired", true);
        catalog.put("adaptationStatus", "RETIRED");
        catalog.put("excludedReason", reason);
        return new AiProviderModel(
                model.modelId(),
                model.displayName(),
                model.modelType(),
                model.source(),
                model.contextWindow(),
                model.maxOutputTokens(),
                model.inputModalities(),
                model.outputModalities(),
                model.features(),
                model.parameterSchema(),
                Map.copyOf(catalog));
    }

    // 只有当前主模型保持启用，旧版本统一标记退役。
    private static AiProviderModel language(
            String modelId,
            String displayName,
            String description,
            String features,
            String inputModalities,
            String outputModalities,
            Integer contextWindow,
            Integer maxOutputTokens) {
        var catalog = new LinkedHashMap<String, Object>();
        catalog.put("provider", MiniMaxProvider.PROVIDER);
        catalog.put("model", modelId);
        catalog.put("source", SOURCE);
        catalog.put("description", description);
        if (!ACTIVE_CHAT_MODEL.equalsIgnoreCase(modelId)) {
            catalog.put("enabled", false);
            catalog.put("retired", true);
            catalog.put("adaptationStatus", "RETIRED");
        }
        return new AiProviderModel(
                modelId,
                displayName,
                AiModelType.CHAT,
                SOURCE,
                contextWindow,
                maxOutputTokens,
                split(inputModalities),
                split(outputModalities),
                split(features),
                Map.copyOf(catalog));
    }

    // 媒体模型按类型生成参数结构，未适配项清空参数避免误填。
    private static AiProviderModel model(
            String modelId,
            String displayName,
            String description,
            AiModelType type,
            String inputModalities,
            String outputModalities,
            String features) {
        var catalog = new LinkedHashMap<String, Object>();
        catalog.put("provider", MiniMaxProvider.PROVIDER);
        catalog.put("model", modelId);
        catalog.put("source", SOURCE);
        catalog.put("description", description);
        var schema = switch (type) {
            case VIDEO -> videoSchema(modelId);
            case IMAGE -> imageSchema();
            default -> Map.<String, Object>of();
        };
        if (excluded(modelId, type)) {
            catalog.put("enabled", false);
            catalog.put("retired", true);
            catalog.put("adaptationStatus", "RETIRED");
            schema = Map.of();
        }
        return new AiProviderModel(
                modelId,
                displayName,
                type,
                SOURCE,
                null,
                null,
                split(inputModalities),
                split(outputModalities),
                split(features),
                schema,
                Map.copyOf(catalog));
    }

    // 只有能力矩阵列出的视频与图片模型允许使用。
    private static boolean excluded(String modelId, AiModelType type) {
        var value = modelId.toLowerCase(Locale.ROOT);
        return switch (type) {
            case VIDEO -> !ACTIVE_VIDEO_MODELS.contains(value);
            case IMAGE -> !ACTIVE_IMAGE_MODELS.contains(value);
            case AUDIO -> true;
            default -> false;
        };
    }

    // H3 声明六种生成模式与参数范围，缺失能力的模型不暴露参数。
    private static Map<String, Object> videoSchema(String modelId) {
        var capability = MiniMaxProvider.videoCapability(modelId);
        if (capability == null) {
            return Map.of();
        }
        var ratios = capability.supportsAdaptiveRatio()
                ? VIDEO_RATIOS
                : VIDEO_RATIOS.stream().filter(ratio -> !"adaptive".equals(ratio)).toList();
        var defaultRatio = capability.supportsAdaptiveRatio() ? "adaptive" : "16:9";
        var parameters = new LinkedHashMap<String, Object>();
        parameters.put(
                "resolution",
                enumParameter(capability.resolutions(), capability.defaultResolution()));
        parameters.put(
                "duration",
                rangeParameter(
                        capability.minDuration(),
                        capability.maxDuration(),
                        capability.defaultDuration()));
        parameters.put("ratio", enumParameter(ratios, defaultRatio));
        parameters.put("audio", booleanParameter(true));
        var defaults = new LinkedHashMap<String, Object>();
        defaults.put("resolution", capability.defaultResolution());
        defaults.put("duration", capability.defaultDuration());
        defaults.put("ratio", defaultRatio);
        defaults.put("audio", true);
        var video = new LinkedHashMap<String, Object>();
        video.put(
                "supportedModes",
                List.of("text", "reference", "frame", "edit", "motion", "continue"));
        video.put("defaults", Map.copyOf(defaults));
        video.put("parameters", Map.copyOf(parameters));
        video.put(
                "limits",
                Map.of("referenceCount", Map.of("min", 1, "max", MiniMaxProvider.MAX_VIDEO_REFERENCE_IMAGES)));
        return Map.of("mediaTypes", Map.of("video", Map.copyOf(video)));
    }

    // 图片参数同时约束参考图数量，避免超过供应商上限。
    private static Map<String, Object> imageSchema() {
        var parameters = new LinkedHashMap<String, Object>();
        parameters.put("resolution", enumParameter(IMAGE_RESOLUTIONS, "4K"));
        parameters.put("ratio", enumParameter(IMAGE_RATIOS, "auto"));
        parameters.put(
                "quantity", rangeParameter(1, MiniMaxProvider.MAX_IMAGE_OUTPUT_QUANTITY, 1));
        var defaults = new LinkedHashMap<String, Object>();
        defaults.put("resolution", "4K");
        defaults.put("ratio", "auto");
        defaults.put("quantity", 1);
        var image = new LinkedHashMap<String, Object>();
        image.put("supportedModes", List.of("text", "edit"));
        image.put("defaults", Map.copyOf(defaults));
        image.put("parameters", Map.copyOf(parameters));
        image.put(
                "limits",
                Map.of(
                        "referenceCount",
                        Map.of("min", 1, "max", MiniMaxProvider.MAX_IMAGE_REFERENCE_IMAGES)));
        return Map.of("mediaTypes", Map.of("image", Map.copyOf(image)));
    }

    // 枚举参数带默认值，前端可直接生成下拉选项。
    private static Map<String, Object> enumParameter(List<String> values, String defaultValue) {
        var parameter = new LinkedHashMap<String, Object>();
        parameter.put("type", "enum");
        parameter.put("enum", values);
        parameter.put("default", defaultValue);
        return Map.copyOf(parameter);
    }

    // 范围包含上下界，默认值必须落在区间内。
    private static Map<String, Object> rangeParameter(int min, int max, int defaultValue) {
        var parameter = new LinkedHashMap<String, Object>();
        parameter.put("type", "integer");
        parameter.put("min", min);
        parameter.put("max", max);
        parameter.put("default", defaultValue);
        return Map.copyOf(parameter);
    }

    // 布尔参数统一提供默认值，减少前端判空。
    private static Map<String, Object> booleanParameter(boolean defaultValue) {
        var parameter = new LinkedHashMap<String, Object>();
        parameter.put("type", "boolean");
        parameter.put("default", defaultValue);
        return Map.copyOf(parameter);
    }

    private static List<String> split(String values) {
        return values == null || values.isBlank() ? List.of() : List.of(values.split(","));
    }
}
