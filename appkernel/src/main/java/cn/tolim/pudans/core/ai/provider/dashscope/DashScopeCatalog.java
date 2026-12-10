package cn.tolim.pudans.core.ai.provider.dashscope;

import cn.tolim.pudans.contract.ai.AiModelType;
import cn.tolim.pudans.core.ai.provider.AiProviderModel;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

final class DashScopeCatalog {

    private static final String SOURCE = "provider-documented";

    private static final List<String> VIDEO_RESOLUTIONS = List.of("480P", "720P", "1080P");

    private static final List<String> VIDEO_RATIOS =
            List.of("adaptive", "21:9", "16:9", "9:16", "1:1", "4:3", "3:4");

    private static final List<String> QWEN_IMAGE_SIZES = List.of(
            "2048*2048", "1536*1024", "1024*1536", "1280*720", "720*1280", "1024*1024", "512*512");

    private static final List<String> AUDIO_LANGUAGES = List.of(
            "zh", "en", "fr", "de", "ja", "ko", "ru", "pt", "th", "id", "vi", "es", "it", "ms", "fil", "ar");

    private static final String AUDIO_LANGUAGE_OTHER = "other";

    private static final String AUDIO_OTHER_LANGUAGE_MODEL = "qwen-audio-3.1-tts-flash";

    private static final List<AiProviderModel> MEDIA_MODELS = List.of(
            model(
                    "wan3.0-video",
                    "万相 3.0 视频生成",
                    "万相 3.0 视频生成，当前适配文生视频、参考图生成与首尾帧生成。",
                    AiModelType.VIDEO,
                    "text,image,video,audio",
                    "video",
                    "video-generation"),
            model(
                    "wan3.0-video-prime",
                    "万相 3.0 视频生成 Prime",
                    "万相 3.0 视频生成 Prime 版，当前适配文生视频、参考图生成与首尾帧生成。",
                    AiModelType.VIDEO,
                    "text,image,video,audio",
                    "video",
                    "video-generation"),
            model(
                    "happywan-prime",
                    "HappyWan Prime 极速版",
                    "HappyWan Prime 极速版视频生成，支持文生视频、参考生成、首尾帧、视频编辑、动作模仿与视频续写。",
                    AiModelType.VIDEO,
                    "text,image,video,audio",
                    "video",
                    "video-generation,video-edit,video-extend"),
            model(
                    "qwen-image-2.0-pro",
                    "千问图像编辑 2.0 Pro",
                    "千问图像 2.0 Pro，支持文生图和多图图像编辑。",
                    AiModelType.IMAGE,
                    "text,image",
                    "image",
                    "image-generation,image-edit",
                    true),
            model(
                    "qwen-image-3.0-pro",
                    "千问图像生成 3.0 Pro",
                    "千问图像生成 3.0 Pro，当前仅适配文生图。",
                    AiModelType.IMAGE,
                    "text,image",
                    "image",
                    "image-generation"),
            model(
                    "qwen-audio-3.1-tts-plus",
                    "千问音频 3.1 TTS Plus",
                    "千问音频 3.1 TTS Plus，支持非流式语音合成。",
                    AiModelType.AUDIO,
                    "text",
                    "audio",
                    "audio-generation"),
            model(
                    "qwen-audio-3.1-tts-flash",
                    "千问音频 3.1 TTS Flash",
                    "千问音频 3.1 TTS Flash，支持非流式语音合成。",
                    AiModelType.AUDIO,
                    "text",
                    "audio",
                    "audio-generation"));

    private DashScopeCatalog() {}

    static List<AiProviderModel> documentedModels() {
        return MEDIA_MODELS;
    }

    // 文档元数据覆盖接口返回的展示名与能力，同时保留渠道侧上下文。
    static AiProviderModel enrich(AiProviderModel model) {
        var metadata = documented(model.modelId());
        if (metadata == null) {
            return model;
        }
        var catalog = new LinkedHashMap<String, Object>();
        catalog.putAll(model.catalog());
        catalog.putAll(metadata.catalog());
        catalog.put("source", SOURCE);
        return new AiProviderModel(
                model.modelId(),
                metadata.displayName(),
                metadata.modelType(),
                SOURCE,
                model.contextWindow(),
                model.maxOutputTokens(),
                metadata.inputModalities(),
                metadata.outputModalities(),
                metadata.features(),
                metadata.parameterSchema(),
                Map.copyOf(catalog));
    }

    // 按标识匹配文档媒体模型，未声明的模型保持原样。
    private static AiProviderModel documented(String modelId) {
        for (var model : MEDIA_MODELS) {
            if (model.modelId().equalsIgnoreCase(modelId)) {
                return model;
            }
        }
        return null;
    }

    private static AiProviderModel model(
            String modelId,
            String displayName,
            String description,
            AiModelType type,
            String inputModalities,
            String outputModalities,
            String features) {
        return model(
                modelId,
                displayName,
                description,
                type,
                inputModalities,
                outputModalities,
                features,
                false);
    }

    // 图片编辑能力决定是否暴露参考图上限，其余媒体模型共用构建逻辑。
    private static AiProviderModel model(
            String modelId,
            String displayName,
            String description,
            AiModelType type,
            String inputModalities,
            String outputModalities,
            String features,
            boolean imageEdit) {
        var catalog = new LinkedHashMap<String, Object>();
        catalog.put("provider", DashScopeProvider.PROVIDER);
        catalog.put("model", modelId);
        catalog.put("source", SOURCE);
        catalog.put("description", description);
        var schema = switch (type) {
            case VIDEO -> videoSchema(modelId);
            case IMAGE -> imageSchema(modelId, imageEdit);
            case AUDIO -> audioSchema(modelId);
            default -> Map.<String, Object>of();
        };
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

    // 视频默认值按官方文档声明，智能时长通过 allowed 单独放行。
    private static Map<String, Object> videoSchema(String modelId) {
        if (modelId != null && modelId.toLowerCase(Locale.ROOT).startsWith("happywan")) {
            return happywanVideoSchema();
        }
        return wan3VideoSchema();
    }

    // 万相 3.0 保持三种已验证模式与 30 秒时长上限。
    private static Map<String, Object> wan3VideoSchema() {
        var parameters = new LinkedHashMap<String, Object>();
        parameters.put("resolution", enumParameter(VIDEO_RESOLUTIONS, "1080P"));
        parameters.put("duration", rangeParameter(2, 30, 5, List.of(-1)));
        parameters.put("ratio", enumParameter(VIDEO_RATIOS, "adaptive"));
        parameters.put("audio", booleanParameter(true));
        parameters.put("frameRole", stringParameter(false));
        var defaults = new LinkedHashMap<String, Object>();
        defaults.put("resolution", "1080P");
        defaults.put("duration", 5);
        defaults.put("ratio", "adaptive");
        defaults.put("audio", true);
        var video = new LinkedHashMap<String, Object>();
        video.put("supportedModes", List.of("text", "reference", "frame"));
        video.put("defaults", Map.copyOf(defaults));
        video.put("parameters", Map.copyOf(parameters));
        video.put("limits", Map.of("referenceCount", Map.of("min", 1, "max", 10)));
        return Map.of("mediaTypes", Map.of("video", Map.copyOf(video)));
    }

    // HappyWan Prime 支持六种前端模式和 45 秒时长。
    private static Map<String, Object> happywanVideoSchema() {
        var parameters = new LinkedHashMap<String, Object>();
        parameters.put("resolution", enumParameter(VIDEO_RESOLUTIONS, "1080P"));
        parameters.put("duration", rangeParameter(2, 45, 5));
        parameters.put("ratio", enumParameter(VIDEO_RATIOS, "adaptive"));
        parameters.put("audio", booleanParameter(true));
        parameters.put("frameRole", stringParameter(false));
        var defaults = new LinkedHashMap<String, Object>();
        defaults.put("resolution", "1080P");
        defaults.put("duration", 5);
        defaults.put("ratio", "adaptive");
        defaults.put("audio", true);
        var video = new LinkedHashMap<String, Object>();
        video.put(
                "supportedModes",
                List.of("text", "reference", "frame", "edit", "motion", "continue"));
        video.put("defaults", Map.copyOf(defaults));
        video.put("parameters", Map.copyOf(parameters));
        video.put("limits", Map.of("referenceCount", Map.of("min", 1, "max", 70)));
        return Map.of("mediaTypes", Map.of("video", Map.copyOf(video)));
    }

    // 图像尺寸按模型文档声明默认值与推荐档位，只有支持编辑的模型才暴露参考图限制。
    private static Map<String, Object> imageSchema(String modelId, boolean imageEdit) {
        var parameters = new LinkedHashMap<String, Object>();
        parameters.put(
                "size",
                modelId.toLowerCase(Locale.ROOT).startsWith("qwen-image-2.0")
                        ? stringParameter(false, null, QWEN_IMAGE_SIZES)
                        : stringParameter(false));
        parameters.put("quantity", rangeParameter(1, 6, 1));
        var defaults = new LinkedHashMap<String, Object>();
        defaults.put("quantity", 1);
        var image = new LinkedHashMap<String, Object>();
        image.put("supportedModes", imageEdit ? List.of("text", "edit") : List.of("text"));
        image.put("defaults", Map.copyOf(defaults));
        image.put("parameters", Map.copyOf(parameters));
        if (imageEdit) {
            image.put("limits", Map.of("referenceCount", Map.of("min", 1, "max", 3)));
        }
        return Map.of("mediaTypes", Map.of("image", Map.copyOf(image)));
    }

    // 语音合成只支持非流式 WAV，语速与音量按官方范围声明。
    private static Map<String, Object> audioSchema(String modelId) {
        var parameters = new LinkedHashMap<String, Object>();
        parameters.put("voiceId", stringParameter(true));
        parameters.put("format", enumParameter(List.of("wav"), "wav"));
        parameters.put("rate", numberRangeParameter(0.5, 2.0, 1.0));
        parameters.put("volume", rangeParameter(0, 100, 50));
        var languages = new ArrayList<>(AUDIO_LANGUAGES);
        if (AUDIO_OTHER_LANGUAGE_MODEL.equalsIgnoreCase(modelId)) {
            languages.add(AUDIO_LANGUAGE_OTHER);
        }
        var languageParameter = new LinkedHashMap<>(enumParameter(languages, null));
        languageParameter.put("optional", true);
        parameters.put("language", Map.copyOf(languageParameter));
        parameters.put("instruction", stringParameter(false));
        var defaults = new LinkedHashMap<String, Object>();
        defaults.put("format", "wav");
        defaults.put("rate", 1.0);
        defaults.put("volume", 50);
        var audio = new LinkedHashMap<String, Object>();
        audio.put("supportedModes", List.of("speech"));
        audio.put("defaults", Map.copyOf(defaults));
        audio.put("parameters", Map.copyOf(parameters));
        return Map.of("mediaTypes", Map.of("audio", Map.copyOf(audio)));
    }

    // 枚举参数带默认值，前端可直接生成下拉选项。
    private static Map<String, Object> enumParameter(List<String> values, String defaultValue) {
        var parameter = new LinkedHashMap<String, Object>();
        parameter.put("type", "enum");
        parameter.put("enum", values);
        if (defaultValue != null) {
            parameter.put("default", defaultValue);
        }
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

    // 小数范围与整数范围分开声明，避免语速被截断。
    private static Map<String, Object> numberRangeParameter(
            double min, double max, double defaultValue) {
        var parameter = new LinkedHashMap<String, Object>();
        parameter.put("type", "number");
        parameter.put("min", min);
        parameter.put("max", max);
        parameter.put("default", defaultValue);
        return Map.copyOf(parameter);
    }

    // 范围之外的合法特殊值通过 allowed 声明，避免放宽区间。
    private static Map<String, Object> rangeParameter(
            int min, int max, int defaultValue, List<Integer> allowed) {
        var parameter = new LinkedHashMap<>(rangeParameter(min, max, defaultValue));
        parameter.put("allowed", allowed);
        return Map.copyOf(parameter);
    }

    // 布尔参数统一提供默认值，减少前端判空。
    private static Map<String, Object> booleanParameter(boolean defaultValue) {
        var parameter = new LinkedHashMap<String, Object>();
        parameter.put("type", "boolean");
        parameter.put("default", defaultValue);
        return Map.copyOf(parameter);
    }

    // 必填字符串由调用方声明，空值校验留给请求转换。
    private static Map<String, Object> stringParameter(boolean required) {
        var parameter = new LinkedHashMap<String, Object>();
        parameter.put("type", "string");
        parameter.put("required", required);
        return Map.copyOf(parameter);
    }

    // 尺寸等字符串参数附带推荐档位，前端可直接生成下拉选项。
    private static Map<String, Object> stringParameter(
            boolean required, String defaultValue, List<String> examples) {
        var parameter = new LinkedHashMap<>(stringParameter(required));
        if (defaultValue != null) {
            parameter.put("default", defaultValue);
        }
        parameter.put("examples", examples);
        return Map.copyOf(parameter);
    }

    // 逗号分隔的能力声明转为列表，空白值返回空列表。
    private static List<String> split(String values) {
        return values == null || values.isBlank() ? List.of() : List.of(values.split(","));
    }
}
