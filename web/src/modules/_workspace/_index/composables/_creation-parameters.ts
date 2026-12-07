import type { AiCreationModel } from "@pudans-dev/api-client";

import { normalizeVoiceLanguage } from "../../_console/modules/dans/voice-library/composables/_voice-language";
import type { AiChatComposerFeatureKind } from "../components/ai-chat-composer/chat-input-types";

export type AiCreationParameterDefinition = {
    defaultValue?: boolean | number | string;
    key: string;
    label: string;
    max?: number;
    min?: number;
    options: readonly { label: string; value: string }[];
    step?: number;
    type: "boolean" | "enum" | "integer" | "number" | "text";
};

const PARAMETER_LABELS: Record<string, string> = {
    audio: "音频",
    background: "背景",
    duration: "时长",
    format: "音频格式",
    instruction: "朗读指令",
    language: "语言",
    previewMode: "预览模式",
    quantity: "数量",
    rate: "语速",
    ratio: "比例",
    resolution: "分辨率",
    size: "尺寸",
    voiceId: "音色",
    volume: "音量",
};

const BACKGROUND_LABELS: Record<string, string> = {
    auto: "自动",
    transparent: "透明",
};

const RATIO_LABELS: Record<string, string> = {
    adaptive: "自适应",
    auto: "自动",
};

const MAX_NUMERIC_PARAMETER_OPTIONS = 100;

const SAFE_VIDEO_RESOLUTION = "720P";

export const SAFE_VIDEO_DURATION_SECONDS = 4;

const SAFE_VIDEO_PIXEL_AREA = 1280 * 720;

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

export function creationModelLogicalId(model: { id?: string; logicalName?: string }): string | null {
    const value = (model.logicalName?.trim() || model.id?.trim() || "").toLowerCase();
    const separator = value.lastIndexOf("/");

    return value ? (separator >= 0 ? value.slice(separator + 1) : value) : null;
}

export function creationParameterDefinitions(
    model: AiCreationModel,
    kind: AiChatComposerFeatureKind | null = null,
): readonly AiCreationParameterDefinition[] {
    const definitions: AiCreationParameterDefinition[] = [];
    const seen = new Set<string>();

    for (const raw of model.params ?? []) {
        const values = objectValues(raw);
        const rawKey = textValue(values?.key) ?? textValue(values?.name);
        const key = rawKey === "voice_id" ? "voiceId" : rawKey;

        if (!values || !key || seen.has(key)) {
            continue;
        }

        const type = textValue(values.type)?.toLowerCase();
        const rawOptions = optionValues(values.enum ?? values.options ?? values.examples ?? values.presets);
        const boolean = type === "boolean" || key === "audio" || key === "previewMode";
        const numeric =
            !boolean && (key === "duration" || key === "quantity" || type === "integer" || type === "number");
        const text = !boolean && !numeric && type === "string";
        const numericType = type === "number" ? "number" : "integer";
        const options = boolean
            ? [
                  { label: "开启", value: "true" },
                  { label: "关闭", value: "false" },
              ]
            : numeric
              ? numericParameterOptions(key, values, rawOptions, kind)
              : rawOptions.map((option) => ({
                    label: optionLabel(key, option.label, option.value, kind),
                    value: option.value,
                }));

        if (!boolean && !text && options.length === 0) {
            continue;
        }

        seen.add(key);
        definitions.push({
            defaultValue: defaultParameterValue(values.default),
            key,
            label: textValue(values.label) ?? PARAMETER_LABELS[key] ?? key,
            max: numberValue(values.max),
            min: numberValue(values.min),
            options,
            step: numberValue(values.step),
            type: boolean ? "boolean" : numeric ? numericType : text ? "text" : "enum",
        });
    }

    return definitions;
}

export function creationModelDefaultSettings(
    model: AiCreationModel,
    kind: AiChatComposerFeatureKind | null = null,
): Record<string, boolean | number | string> {
    const settings: Record<string, boolean | number | string> = {};

    for (const definition of creationParameterDefinitions(model, kind)) {
        const declared = definition.defaultValue;
        // 语种为空时交给音色元数据决定，不能自动选中模型首项。
        const fallbackOption = definition.key === "language" ? undefined : definition.options[0]?.value;
        const value =
            definition.type === "boolean"
                ? declared !== undefined
                    ? declared === true
                    : definition.options[0]?.value === "true"
                : (declared ?? fallbackOption);

        if (value !== undefined && value !== "") {
            settings[definition.key] =
                (definition.type === "integer" || definition.type === "number") && typeof value === "string"
                    ? Number(value)
                    : value;
        }
    }

    return settings;
}

// 视频保底档位必须落在模型声明的选项内，缺少声明时使用 720P。
export function safeVideoResolution(options: readonly string[], requested?: string): string {
    const normalized = requested?.trim().toUpperCase();

    if (normalized) {
        const exact = options.find((option) => option.toUpperCase() === normalized);

        if (exact) {
            return exact;
        }
    }

    const ranked = options.flatMap((option) => {
        const rank = VIDEO_RESOLUTION_RANK[option.toUpperCase()];

        return rank === undefined ? [] : [{ option, rank }];
    });

    if (ranked.length > 0) {
        const sorted = ranked.sort((left, right) => left.rank - right.rank);
        const floor = VIDEO_RESOLUTION_RANK[SAFE_VIDEO_RESOLUTION];
        const safe = sorted.find((entry) => entry.rank >= floor);

        return safe?.option ?? sorted[sorted.length - 1]?.option ?? "";
    }

    const pixelOptions = options.flatMap((option) => {
        const size = parsePixelSize(option);

        return size ? [{ area: size.width * size.height, option }] : [];
    });

    if (pixelOptions.length > 0) {
        const minimum = pixelOptions.filter((entry) => entry.area >= SAFE_VIDEO_PIXEL_AREA);

        if (minimum.length > 0) {
            return minimum.reduce((smallest, entry) => (entry.area < smallest.area ? entry : smallest)).option;
        }

        return pixelOptions.reduce((largest, entry) => (entry.area > largest.area ? entry : largest)).option;
    }

    return "";
}

// 视频时长始终落在模型声明的档位内，缺失时回落到 4 秒。
function safeVideoDuration(definition: AiCreationParameterDefinition | undefined, requested: unknown): number {
    if (!definition) {
        return SAFE_VIDEO_DURATION_SECONDS;
    }

    const values = definition.options.flatMap((option) => {
        const parsed = Number(option.value);

        return Number.isFinite(parsed) && parsed > 0 ? [parsed] : [];
    });
    const minimum = definition.min ?? (values.length > 0 ? Math.min(...values) : 1);
    const maximum = definition.max ?? (values.length > 0 ? Math.max(...values) : minimum);
    const preferred = Math.min(Math.max(SAFE_VIDEO_DURATION_SECONDS, minimum), Math.max(minimum, maximum));
    const parsed = numberValue(requested);
    const candidate = parsed !== undefined && parsed > 0 ? parsed : preferred;
    const bounded = Math.min(Math.max(candidate, minimum), Math.max(minimum, maximum));

    return values.length > 0 ? nearestNumber(bounded, values) : roundNumber(bounded);
}

// 提交前按模型声明收敛设置，视频关键参数缺失时强制保底。
export function safeCreationSettings(
    model: AiCreationModel,
    kind: AiChatComposerFeatureKind | null,
    requested: Record<string, unknown>,
): Record<string, boolean | number | string> {
    const definitions = creationParameterDefinitions(model, kind);
    const defaults = creationModelDefaultSettings(model, kind);
    const settings: Record<string, boolean | number | string> = {};

    for (const [key, value] of Object.entries(requested)) {
        if (typeof value === "boolean") {
            settings[key] = value;
        } else if (typeof value === "number" && Number.isFinite(value)) {
            settings[key] = value;
        } else if (typeof value === "string" && value.trim()) {
            settings[key] = value.trim();
        }
    }

    for (const definition of definitions) {
        const value = safeParameterValue(definition, requested[definition.key], defaults[definition.key]);

        if (value !== undefined) {
            settings[definition.key] = value;
        }
    }

    if (kind === "video") {
        const resolutionDefinition = definitions.find((definition) => definition.key === "resolution");
        const resolutionOptions = resolutionDefinition?.options.map((option) => option.value) ?? [];

        settings.resolution =
            safeVideoResolution(resolutionOptions, textValue(requested.resolution)) || SAFE_VIDEO_RESOLUTION;
        settings.duration = safeVideoDuration(
            definitions.find((definition) => definition.key === "duration"),
            requested.duration,
        );
    }

    return settings;
}

function safeParameterValue(
    definition: AiCreationParameterDefinition,
    requested: unknown,
    fallback: boolean | number | string | undefined,
): boolean | number | string | undefined {
    if (definition.type === "boolean") {
        if (typeof requested === "boolean") {
            return requested;
        }
        if (typeof fallback === "boolean") {
            return fallback;
        }

        return definition.options[0]?.value === "true";
    }

    if (definition.type === "text") {
        return textValue(requested) ?? textValue(fallback);
    }

    if (definition.type === "integer") {
        const values = definition.options.flatMap((option) => {
            const parsed = Number(option.value);

            return Number.isFinite(parsed) ? [parsed] : [];
        });
        const minimum = definition.min ?? (values.length > 0 ? Math.min(...values) : 1);
        const maximum = definition.max ?? (values.length > 0 ? Math.max(...values) : minimum);
        const parsedRequested = numberValue(requested);
        const exact = parsedRequested === undefined ? undefined : values.find((value) => value === parsedRequested);

        if (exact !== undefined) {
            return exact;
        }
        const declared = numberValue(fallback);
        const bounded = Math.min(maximum, Math.max(minimum, Math.round(parsedRequested ?? declared ?? minimum)));
        const value = values.length > 0 ? nearestNumber(bounded, values) : bounded;

        return Math.min(maximum, Math.max(minimum, value));
    }

    if (definition.type === "number") {
        const values = definition.options.flatMap((option) => {
            const parsed = Number(option.value);

            return Number.isFinite(parsed) ? [parsed] : [];
        });
        const minimum = definition.min ?? (values.length > 0 ? Math.min(...values) : 0);
        const maximum = definition.max ?? (values.length > 0 ? Math.max(...values) : Math.max(minimum, 1));
        const parsedRequested = numberValue(requested);
        const declared = numberValue(fallback);
        const value = Math.min(maximum, Math.max(minimum, parsedRequested ?? declared ?? minimum));

        return Math.round(value * 100) / 100;
    }

    const requestedText =
        definition.key === "language" ? normalizeVoiceLanguage(textValue(requested)) : textValue(requested);
    if (definition.key === "language" && !requestedText) {
        return undefined;
    }
    const exact = requestedText ? definition.options.find((option) => option.value === requestedText) : undefined;

    if (exact) {
        return exact.value;
    }
    if (definition.key === "language") {
        return undefined;
    }
    const normalizedRequested = requestedText?.toLowerCase();
    const matched = normalizedRequested
        ? definition.options.find((option) => option.value.toLowerCase() === normalizedRequested)
        : undefined;
    const fallbackText = textValue(fallback);
    const fallbackOption = fallbackText
        ? definition.options.find(
              (option) => option.value === fallbackText || option.value.toLowerCase() === fallbackText.toLowerCase(),
          )
        : undefined;

    return (matched ?? fallbackOption ?? definition.options[0])?.value;
}

export function nearestNumber(value: number, options: readonly number[]): number {
    if (options.length === 0) {
        return value;
    }

    return options.reduce((closest, option) =>
        Math.abs(option - value) < Math.abs(closest - value) ? option : closest,
    );
}

function optionValues(value: unknown): readonly { label: string; value: string }[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return value.flatMap((item) => {
        if (typeof item === "string" || typeof item === "number") {
            return [{ label: String(item), value: String(item) }];
        }

        const values = objectValues(item);
        const optionValue = textValue(values?.value) ?? textValue(values?.key) ?? textValue(values?.id);

        return optionValue ? [{ label: textValue(values?.label) ?? optionValue, value: optionValue }] : [];
    });
}

function numericParameterOptions(
    key: string,
    values: Record<string, unknown>,
    explicitOptions: readonly { label: string; value: string }[],
    kind: AiChatComposerFeatureKind | null,
): readonly { label: string; value: string }[] {
    if (explicitOptions.length > 0) {
        return explicitOptions.map((option) => ({
            label: optionLabel(key, option.label, option.value, kind),
            value: option.value,
        }));
    }

    const numbers = new Set<number>(numberValues(values.allowed));
    const min = numberValue(values.min);
    const max = numberValue(values.max);
    const defaultValue = numberValue(values.default);
    const declaredStep = numberValue(values.step);
    const decimal = textValue(values.type)?.toLowerCase() === "number";
    const step = declaredStep !== undefined && declaredStep > 0 ? declaredStep : decimal ? 0.1 : 1;

    if (defaultValue !== undefined) {
        numbers.add(defaultValue);
    }
    if (min !== undefined && max !== undefined && max >= min) {
        const span = max - min;
        const interval =
            span / step + 1 > MAX_NUMERIC_PARAMETER_OPTIONS
                ? Math.ceil(span / (MAX_NUMERIC_PARAMETER_OPTIONS - 1) / step) * step
                : step;
        const stepCount = Math.floor(span / interval + 1e-9);

        for (let index = 0; index <= stepCount; index += 1) {
            numbers.add(roundNumber(min + index * interval));
        }
        numbers.add(roundNumber(max));
    } else if (min !== undefined) {
        numbers.add(min);
    } else if (max !== undefined) {
        numbers.add(max);
    }

    return [...numbers]
        .sort((left, right) => left - right)
        .map((value) => {
            const text = String(value);

            return { label: optionLabel(key, text, text, kind), value: text };
        });
}

function optionLabel(key: string, label: string, value: string, kind: AiChatComposerFeatureKind | null): string {
    if (label !== value) {
        return label;
    }
    if (key === "background") {
        return BACKGROUND_LABELS[value] ?? value;
    }
    if (key === "ratio") {
        return RATIO_LABELS[value] ?? value;
    }
    if (key === "duration") {
        return value === "-1" ? "智能时长" : `${value} 秒`;
    }
    if (key === "quantity") {
        return `${value} ${kind === "image" ? "张" : "段"}`;
    }
    if (key === "size" && value.includes("*")) {
        return value.replace("*", " × ");
    }

    return value;
}

function defaultParameterValue(value: unknown): boolean | number | string | undefined {
    if (typeof value === "boolean" || typeof value === "number" || typeof value === "string") {
        return value;
    }

    return undefined;
}

function objectValues(value: unknown): Record<string, unknown> | undefined {
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function textValue(value: unknown): string | undefined {
    if (typeof value === "string" && value.trim()) {
        return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
        return String(value);
    }

    return undefined;
}

function numberValue(value: unknown): number | undefined {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }
    if (typeof value === "string" && value.trim()) {
        const parsed = Number(value);

        return Number.isFinite(parsed) ? parsed : undefined;
    }

    return undefined;
}

function numberValues(value: unknown): readonly number[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return value.flatMap((item) => {
        const parsed = numberValue(item);

        return parsed === undefined ? [] : [parsed];
    });
}

function roundNumber(value: number): number {
    return Math.round(value * 100) / 100;
}

function parsePixelSize(value: string): { height: number; width: number } | undefined {
    const [width, height] = value.trim().replace(/[xX×]/g, "*").split("*").map(Number);

    return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { height, width } : undefined;
}
