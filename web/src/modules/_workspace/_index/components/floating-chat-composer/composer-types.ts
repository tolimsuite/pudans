import {
    type MockModelCapability,
    type MockNumberRange,
    durationOptionsFor,
    findModel,
    ratioOptionsFor,
    resolutionOptionsFor,
} from "@/demo/_demo-model-registry";

export type ComposerMediaMode = "audio" | "image" | "video";

const VIDEO_TOOL_MODES = ["text", "reference", "frame", "edit", "motion", "continue"] as const;

const IMAGE_TOOL_MODES = ["default"] as const;

const AUDIO_TOOL_MODES = ["default"] as const;

export type ComposerToolMode =
    (typeof VIDEO_TOOL_MODES)[number] | (typeof IMAGE_TOOL_MODES)[number] | (typeof AUDIO_TOOL_MODES)[number];

export const COMPOSER_BACKGROUND_OPTIONS = [
    { label: "自动", value: "auto" },
    { label: "透明", value: "transparent" },
    { label: "不透明", value: "opaque" },
] as const;

export type ComposerBackground = (typeof COMPOSER_BACKGROUND_OPTIONS)[number]["value"];

export type ComposerSettingsValue = {
    background: ComposerBackground;
    duration: number;
    previewMode: boolean;
    ratio: string;
    resolution: string;
};

export type ComposerAudioSettingsValue = {
    backgroundPrompt?: string;
    language?: string;
    speed: number;
    voiceId?: string;
    voiceName?: string;
    volume: number;
};

export type ComposerModelValue = string;

export type ComposerModelOption = {
    capability?: MockModelCapability;
    description?: string;
    id: string;
    label: string;
    parameterKeys?: readonly string[];
    provider?: string;
    requestId?: string;
    supportedModes?: readonly string[];
};

export type ComposerModelReference = string | ComposerModelOption | undefined;

export type ComposerTemplatePreset = {
    key: string;
    mediaMode: "image" | "video";
    modelId?: string;
    fallbackNotice?: string;
    notice?: string;
    prompt: string;
    settings?: Partial<Pick<ComposerSettingsValue, "background" | "duration" | "ratio" | "resolution">>;
    settingsPolicy?: "default" | "safe-fallback";
};

export type ComposerSubmission = {
    audioEnabled: boolean;
    audioSettings: ComposerAudioSettingsValue;
    files: File[];
    mediaMode: ComposerMediaMode;
    modelId: string;
    multiCamera: boolean;
    parameterKeys?: readonly string[];
    prompt: string;
    quantity: number;
    requestId?: string;
    settings: ComposerSettingsValue;
    toolMode: ComposerToolMode;
};

export const DEFAULT_COMPOSER_MEDIA_MODE: ComposerMediaMode = "video";
const DEFAULT_COMPOSER_TOOL_MODE: ComposerToolMode = "text";
const DEFAULT_COMPOSER_IMAGE_TOOL_MODE: ComposerToolMode = "default";

export const COMPOSER_RESOLUTION_OPTIONS = ["480P", "720P", "768P", "1080P", "2K"] as const;
export const COMPOSER_IMAGE_RESOLUTION_OPTIONS = ["1K", "2K", "4K"] as const;
export const DEFAULT_COMPOSER_VIDEO_RESOLUTION = "768P";
export const DEFAULT_COMPOSER_IMAGE_RESOLUTION = "1K";
export const COMPOSER_RATIO_OPTIONS = ["adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"] as const;
export const COMPOSER_IMAGE_RATIO_OPTIONS = [
    "auto",
    "1:1",
    "16:9",
    "9:16",
    "4:3",
    "3:4",
    "5:4",
    "4:5",
    "3:2",
    "2:3",
    "21:9",
] as const;
export const COMPOSER_MIN_DURATION = 4;
export const COMPOSER_MAX_DURATION = 80;

export const DEFAULT_COMPOSER_SETTINGS: ComposerSettingsValue = {
    background: "auto",
    duration: 4,
    previewMode: false,
    ratio: "16:9",
    resolution: DEFAULT_COMPOSER_VIDEO_RESOLUTION,
};

const FALLBACK_COMPOSER_DURATION_RANGE: MockNumberRange = {
    defaultValue: DEFAULT_COMPOSER_SETTINGS.duration,
    max: COMPOSER_MAX_DURATION,
    min: COMPOSER_MIN_DURATION,
    step: 1,
};

const FALLBACK_COMPOSER_QUANTITY_MAX = 10;

export const DEFAULT_COMPOSER_AUDIO_SETTINGS: ComposerAudioSettingsValue = {
    speed: 1,
    volume: 50,
};

export const COMPOSER_AUDIO_EMOTION_TAGS = ["悲伤", "惊叹", "深沉大声呐喊", "颤抖", "愤怒", "兴奋"] as const;
export const COMPOSER_AUDIO_ACTION_TAGS = ["倒吸一口气", "叹息", "清嗓", "咯咯笑", "大笑", "咳嗽"] as const;
export const COMPOSER_AUDIO_TAGS = [...COMPOSER_AUDIO_EMOTION_TAGS, ...COMPOSER_AUDIO_ACTION_TAGS];

export function getComposerToolModes(mediaMode: ComposerMediaMode): readonly ComposerToolMode[] {
    if (mediaMode === "video") {
        return VIDEO_TOOL_MODES;
    }

    return mediaMode === "image" ? IMAGE_TOOL_MODES : AUDIO_TOOL_MODES;
}

export function getDefaultComposerToolMode(mediaMode: ComposerMediaMode): ComposerToolMode {
    return mediaMode === "video" ? DEFAULT_COMPOSER_TOOL_MODE : DEFAULT_COMPOSER_IMAGE_TOOL_MODE;
}

export function composerModelsForToolMode(
    models: readonly ComposerModelOption[],
    mediaMode: ComposerMediaMode,
    toolMode: ComposerToolMode,
): readonly ComposerModelOption[] {
    if (mediaMode !== "video" || toolMode === "default") {
        return models;
    }

    return models.filter((option) => !option.supportedModes || option.supportedModes.includes(toolMode));
}

export function getComposerBackgroundLabel(background: ComposerBackground): string {
    return (
        COMPOSER_BACKGROUND_OPTIONS.find((option) => option.value === background)?.label ??
        COMPOSER_BACKGROUND_OPTIONS[0].label
    );
}

export function composerModelCapability(
    model: ComposerModelReference,
    mediaMode: ComposerMediaMode,
): MockModelCapability | undefined {
    if (mediaMode !== "image" && mediaMode !== "video") {
        return undefined;
    }

    if (!model) {
        return undefined;
    }

    return typeof model === "string"
        ? findModel(model, mediaMode)
        : (model.capability ?? findModel(model.id, mediaMode));
}

export function composerParameterKeys(model: ComposerModelReference, mediaMode: ComposerMediaMode): readonly string[] {
    if (!model || typeof model === "string") {
        return [];
    }

    if (model.parameterKeys) {
        return model.parameterKeys;
    }

    const capability = composerModelCapability(model, mediaMode);
    const keys: string[] = [];

    if (capability?.resolutions?.length) {
        keys.push("resolution");
    }
    if (capability?.ratios?.length) {
        keys.push("ratio");
    }
    if (capability?.kind === "video") {
        keys.push("duration", "audio");
    }
    if (capability?.quantityRange) {
        keys.push("quantity");
    }

    return keys;
}

export function composerHasParameter(
    model: ComposerModelReference,
    mediaMode: ComposerMediaMode,
    key: string,
): boolean {
    return composerParameterKeys(model, mediaMode).includes(key);
}

export function composerResolutionKey(
    model: ComposerModelReference,
    mediaMode: ComposerMediaMode,
): "resolution" | "size" {
    return composerHasParameter(model, mediaMode, "size") ? "size" : "resolution";
}

export function composerHasSettings(model: ComposerModelReference, mediaMode: ComposerMediaMode): boolean {
    return ["resolution", "size", "ratio", "duration", "background", "previewMode"].some((key) =>
        composerHasParameter(model, mediaMode, key),
    );
}

export function composerResolutionOptions(
    model: ComposerModelReference,
    mediaMode: ComposerMediaMode,
): readonly string[] {
    const capability = composerModelCapability(model, mediaMode);
    const options = capability ? resolutionOptionsFor(capability) : [];

    if (options.length > 0) {
        return options;
    }

    if (mediaMode === "image") {
        return COMPOSER_IMAGE_RESOLUTION_OPTIONS;
    }

    return mediaMode === "video" ? COMPOSER_RESOLUTION_OPTIONS : [];
}

export function composerRatioOptions(
    model: ComposerModelReference,
    mediaMode: ComposerMediaMode,
    toolMode?: ComposerToolMode,
): readonly string[] {
    const capability = composerModelCapability(model, mediaMode);
    let options = capability ? ratioOptionsFor(capability) : [];

    if (options.length === 0) {
        options =
            mediaMode === "image" ? COMPOSER_IMAGE_RATIO_OPTIONS : mediaMode === "video" ? COMPOSER_RATIO_OPTIONS : [];
    }

    if (mediaMode === "video" && (toolMode === "text" || toolMode === "frame")) {
        return options.filter((option) => option !== "adaptive");
    }

    return options;
}

export function composerDurationBounds(model: ComposerModelReference, mediaMode: ComposerMediaMode): MockNumberRange {
    return composerModelCapability(model, mediaMode)?.durationRange ?? FALLBACK_COMPOSER_DURATION_RANGE;
}

export function composerQuantityLimit(model: ComposerModelReference, mediaMode: ComposerMediaMode): number {
    if (mediaMode !== "image" || !composerHasParameter(model, mediaMode, "quantity")) {
        return 1;
    }

    return composerModelCapability(model, mediaMode)?.quantityRange?.max ?? FALLBACK_COMPOSER_QUANTITY_MAX;
}

export function normalizeComposerQuantity(
    model: ComposerModelReference,
    mediaMode: ComposerMediaMode,
    quantity: number | undefined,
): number {
    if (mediaMode !== "image" || !composerHasParameter(model, mediaMode, "quantity")) {
        return 1;
    }

    const range = composerModelCapability(model, mediaMode)?.quantityRange;
    const min = range?.min ?? 1;
    const fallback = range?.defaultValue ?? 1;
    const parsed =
        typeof quantity === "number" && Number.isFinite(quantity) && quantity > 0 ? Math.round(quantity) : fallback;

    return Math.min(composerQuantityLimit(model, mediaMode), Math.max(min, parsed));
}

export function composerDefaultSettings(
    mediaMode: ComposerMediaMode,
    model: ComposerModelReference,
    toolMode?: ComposerToolMode,
): ComposerSettingsValue {
    const capability = composerModelCapability(model, mediaMode);
    const resolutionOptions = composerResolutionOptions(model, mediaMode);
    const ratioOptions = composerRatioOptions(model, mediaMode, toolMode);
    const knownImageModel = mediaMode === "image" && Boolean(capability);
    const fallbackResolution =
        mediaMode === "image" ? DEFAULT_COMPOSER_IMAGE_RESOLUTION : DEFAULT_COMPOSER_VIDEO_RESOLUTION;
    const fallbackRatio = mediaMode === "video" ? "16:9" : knownImageModel ? "auto" : DEFAULT_COMPOSER_SETTINGS.ratio;
    const resolution =
        mediaMode === "image"
            ? safeImageResolution(resolutionOptions, undefined, "auto")
            : resolutionOptions.length > 0
              ? lowestVideoResolution(resolutionOptions)
              : resolutionOptions.includes(fallbackResolution)
                ? fallbackResolution
                : (resolutionOptions[0] ?? fallbackResolution);
    const ratio =
        capability?.defaultRatio && ratioOptions.includes(capability.defaultRatio)
            ? capability.defaultRatio
            : ratioOptions.includes(fallbackRatio)
              ? fallbackRatio
              : (ratioOptions[0] ?? fallbackRatio);

    return {
        background: "auto",
        duration: normalizeComposerDuration(model, mediaMode, undefined),
        previewMode: false,
        ratio,
        resolution,
    };
}

export function normalizeComposerSettings(
    mediaMode: ComposerMediaMode,
    model: ComposerModelReference,
    value: ComposerSettingsValue,
    toolMode?: ComposerToolMode,
): ComposerSettingsValue {
    const defaults = composerDefaultSettings(mediaMode, model, toolMode);
    const resolutionOptions = composerResolutionOptions(model, mediaMode);
    const ratioOptions = composerRatioOptions(model, mediaMode, toolMode);

    return {
        background: value.background,
        duration: normalizeComposerDuration(model, mediaMode, value.duration),
        previewMode: value.previewMode,
        ratio: ratioOptions.includes(value.ratio) ? value.ratio : defaults.ratio,
        resolution: resolutionOptions.includes(value.resolution) ? value.resolution : defaults.resolution,
    };
}

// 做同款只接受模型可用的参数，缺失分辨率时优先回落到低风险的 720P 档
export function composerRemixSettings(
    mediaMode: "image" | "video",
    model: ComposerModelReference,
    source: Partial<Pick<ComposerSettingsValue, "duration" | "ratio" | "resolution">>,
    toolMode?: ComposerToolMode,
): ComposerSettingsValue {
    const defaults = composerDefaultSettings(mediaMode, model, toolMode);
    const ratioOptions = composerRatioOptions(model, mediaMode, toolMode);
    const requestedRatio = normalizeComposerRatio(source.ratio);
    const ratio = requestedRatio && ratioOptions.includes(requestedRatio) ? requestedRatio : defaults.ratio;
    const resolutionOptions = composerResolutionOptions(model, mediaMode);
    const resolution =
        mediaMode === "video"
            ? safeVideoResolution(resolutionOptions, source.resolution)
            : safeImageResolution(resolutionOptions, source.resolution, ratio);
    const duration =
        mediaMode === "video" ? normalizeComposerDuration(model, mediaMode, source.duration) : defaults.duration;

    return normalizeComposerSettings(
        mediaMode,
        model,
        {
            background: "auto",
            duration,
            previewMode: false,
            ratio,
            resolution,
        },
        toolMode,
    );
}

const VIDEO_RESOLUTION_RANK: Record<string, number> = {
    "360P": 0,
    "480P": 1,
    "540P": 2,
    "720P": 3,
    "768P": 4,
    "1080P": 5,
    "2K": 6,
    "4K": 7,
};

const IMAGE_RESOLUTION_RANK: Record<string, number> = {
    "1K": 0,
    "2K": 1,
    "4K": 2,
};

function normalizeComposerRatio(value: string | undefined): string | undefined {
    const normalized = value
        ?.trim()
        .replace("：", ":")
        .replace(/\s*\/\s*/g, ":")
        .replace(/\s*:\s*/g, ":");

    return normalized && (normalized.includes(":") || normalized === "auto" || normalized === "adaptive")
        ? normalized
        : undefined;
}

function normalizePixelSize(value: string | undefined): string | undefined {
    return value?.trim().replace(/[xX×]/g, "*").replace(/\s+/g, "");
}

function parsePixelArea(value: string): { height: number; width: number } | undefined {
    const [width, height] = value.split("*").map(Number);

    return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { height, width } : undefined;
}

function parseComposerRatio(value: string | undefined): { height: number; width: number } | undefined {
    const [width, height] = value?.split(":").map(Number) ?? [];

    return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { height, width } : undefined;
}

function safeVideoResolution(options: readonly string[], requested: string | undefined): string {
    const normalized = requested?.trim().toUpperCase();

    if (normalized && options.includes(normalized)) {
        return normalized;
    }

    if (options.includes("720P")) {
        return "720P";
    }

    return (
        [...options].sort(
            (left, right) =>
                (VIDEO_RESOLUTION_RANK[left.toUpperCase()] ?? Number.MAX_SAFE_INTEGER) -
                (VIDEO_RESOLUTION_RANK[right.toUpperCase()] ?? Number.MAX_SAFE_INTEGER),
        )[0] ?? DEFAULT_COMPOSER_VIDEO_RESOLUTION
    );
}

function lowestVideoResolution(options: readonly string[]): string {
    return (
        [...options].sort(
            (left, right) =>
                (VIDEO_RESOLUTION_RANK[left.toUpperCase()] ?? Number.MAX_SAFE_INTEGER) -
                (VIDEO_RESOLUTION_RANK[right.toUpperCase()] ?? Number.MAX_SAFE_INTEGER),
        )[0] ?? DEFAULT_COMPOSER_VIDEO_RESOLUTION
    );
}

function safeImageResolution(options: readonly string[], requested: string | undefined, ratio: string): string {
    const normalized = normalizePixelSize(requested)?.toUpperCase();

    if (normalized) {
        const exact = options.find((option) => option.toUpperCase() === normalized);

        if (exact) {
            return exact;
        }
    }

    const pixelOptions = options.flatMap((option) => {
        const area = parsePixelArea(option);

        return area ? [{ area, option }] : [];
    });

    if (pixelOptions.length > 0) {
        const target = parseComposerRatio(ratio);
        const matching = target
            ? pixelOptions.filter(
                  ({ area }) => Math.abs(area.width / area.height - target.width / target.height) < 0.01,
              )
            : [];
        const candidates = matching.length > 0 ? matching : pixelOptions;

        return candidates.reduce((smallest, candidate) =>
            candidate.area.width * candidate.area.height < smallest.area.width * smallest.area.height
                ? candidate
                : smallest,
        ).option;
    }

    return (
        [...options].sort(
            (left, right) =>
                (IMAGE_RESOLUTION_RANK[left.toUpperCase()] ?? Number.MAX_SAFE_INTEGER) -
                (IMAGE_RESOLUTION_RANK[right.toUpperCase()] ?? Number.MAX_SAFE_INTEGER),
        )[0] ?? DEFAULT_COMPOSER_IMAGE_RESOLUTION
    );
}

function composerDurationOptions(model: ComposerModelReference, mediaMode: ComposerMediaMode): readonly number[] {
    const capability = composerModelCapability(model, mediaMode);
    const options = capability ? durationOptionsFor(capability) : [];

    if (options.length > 0) {
        return options;
    }

    return Array.from(
        { length: FALLBACK_COMPOSER_DURATION_RANGE.max - FALLBACK_COMPOSER_DURATION_RANGE.min + 1 },
        (_, index) => FALLBACK_COMPOSER_DURATION_RANGE.min + index,
    );
}

function normalizeComposerDuration(
    model: ComposerModelReference,
    mediaMode: ComposerMediaMode,
    duration: number | undefined,
): number {
    const bounds = composerDurationBounds(model, mediaMode);
    const options = composerDurationOptions(model, mediaMode);
    const fallback = nearestNumber(bounds.defaultValue, options);
    const parsed =
        typeof duration === "number" && Number.isFinite(duration) && duration > 0 ? Math.round(duration) : fallback;
    const bounded = parsed < bounds.min || parsed > bounds.max ? fallback : parsed;

    return nearestNumber(bounded, options);
}

function nearestNumber(value: number, options: readonly number[]): number {
    if (options.length === 0) {
        return value;
    }

    return options.reduce((closest, option) =>
        Math.abs(option - value) < Math.abs(closest - value) ? option : closest,
    );
}
