import type {
    AiCatalogItem,
    AiChatCatalog,
    AiCreationCatalog,
    AiCreationModel,
    AiModelCatalogItem,
} from "@pudans-dev/api-client";

import {
    creationModelLabel,
    creationModelLogicalId,
    creationModelPosition,
    creationParameterOverrides,
} from "../../modules/create/composables/_generation";
import type { AiChatComposerFeatureKind, AiChatComposerFeatureParams } from "./chat-input-types";

export const AI_CHAT_CATALOG_QUERY_KEY = ["index", "ai-chat-catalog"] as const;

export type AiChatComposerCreationMode = "audio" | "image" | "video";

export type AiChatModelChoice = {
    badge?: string;
    default?: boolean;
    description?: string;
    id: string;
    label: string;
    logicalName?: string;
    placeholder?: boolean;
    provider: string;
    supportsReasoning: boolean;
};

export type AiCreationModelChoice = {
    id: string;
    label: string;
    logicalId: string;
    model: AiCreationModel;
    provider?: string;
};

export type AiReasoningChoice = {
    label: string;
    standard?: boolean;
    value: string;
};

export type AiCreationParameterDefinition = {
    defaultValue?: boolean | number | string;
    key: string;
    label: string;
    max?: number;
    min?: number;
    options: readonly { label: string; value: string }[];
    step?: number;
    type: "boolean" | "enum" | "integer";
};

const PARAMETER_LABELS: Record<string, string> = {
    audio: "音频",
    background: "背景",
    duration: "时长",
    previewMode: "预览模式",
    quantity: "数量",
    ratio: "比例",
    resolution: "分辨率",
    size: "尺寸",
    voiceId: "音色",
};

const IMAGE_SIZE_PRESETS: readonly { label: string; value: string }[] = [
    { label: "自动", value: "" },
    { label: "2048 × 2048", value: "2048*2048" },
    { label: "2048 × 1152", value: "2048*1152" },
    { label: "1152 × 2048", value: "1152*2048" },
    { label: "2048 × 1536", value: "2048*1536" },
    { label: "1536 × 2048", value: "1536*2048" },
    { label: "1536 × 1024", value: "1536*1024" },
    { label: "1024 × 1536", value: "1024*1536" },
    { label: "1024 × 1024", value: "1024*1024" },
];

const STANDARD_REASONING_CHOICES: readonly AiReasoningChoice[] = [
    { label: "低", standard: true, value: "low" },
    { label: "中", standard: true, value: "medium" },
    { label: "高", standard: true, value: "high" },
    { label: "极高", standard: true, value: "xhigh" },
    { label: "最高", standard: true, value: "max" },
];

const BACKGROUND_LABELS: Record<string, string> = {
    auto: "自动",
    transparent: "透明",
};

const RATIO_LABELS: Record<string, string> = {
    adaptive: "自适应",
    auto: "自动",
};

const MAX_NUMERIC_PARAMETER_OPTIONS = 100;

type ApprovedChatModel = {
    badge?: string;
    default?: boolean;
    description: string;
    key: string;
    label: string;
    placeholder?: boolean;
    provider: string;
    supportsReasoning: boolean;
};

// 对话模型按确认清单固定展示，未接入项降级为占位。
const APPROVED_CHAT_MODELS: readonly ApprovedChatModel[] = [
    {
        badge: "默认",
        default: true,
        description: "DeepSeek V4.1 Flash，1M 上下文，支持思考模式。",
        key: "deepseek-flash",
        label: "DeepSeek V4.1 Flash",
        provider: "deepseek",
        supportsReasoning: true,
    },
    {
        badge: "占位",
        description: "DeepSeek V4 Pro，面向复杂推理与长链路任务。",
        key: "deepseek-v4-pro",
        label: "DeepSeek V4 Pro",
        placeholder: true,
        provider: "deepseek",
        supportsReasoning: false,
    },
    {
        badge: "推理",
        description: "MiniMax M3.1 Flash，1M 上下文原生多模态模型。",
        key: "minimax-m3.1-flash",
        label: "MiniMax M3.1 Flash",
        provider: "minimax",
        supportsReasoning: true,
    },
];

export function chatModelChoices(catalog: AiChatCatalog | undefined): readonly AiChatModelChoice[] {
    if (!catalog) {
        return [];
    }

    const models = catalog.models ?? [];

    return APPROVED_CHAT_MODELS.map((approved) => {
        const model = models.find((candidate) => matchesApprovedChatModel(candidate, approved));
        const id = model?.id?.trim();
        const placeholder = approved.placeholder === true || !model || !id || hasCapability(model, "placeholder");
        const supportsReasoning =
            !placeholder && (approved.supportsReasoning || (model !== undefined && modelSupportsReasoning(model)));

        return {
            badge: placeholder ? (approved.placeholder ? "占位" : "未接入") : approved.badge,
            default: approved.default === true,
            description: model?.description?.trim() || approved.description,
            id: id || approved.key,
            label: approved.label,
            logicalName: model?.logicalName?.trim() || undefined,
            placeholder,
            provider: approved.provider,
            supportsReasoning,
        };
    });
}

function matchesApprovedChatModel(model: AiModelCatalogItem, approved: ApprovedChatModel): boolean {
    const keys = [model.id, model.logicalName].flatMap(modelKey);
    if (keys.includes(approved.key)) {
        return true;
    }

    const searchable = [model.id, model.logicalName, model.displayName]
        .filter((value): value is string => Boolean(value?.trim()))
        .join(" ")
        .toLowerCase();

    if (approved.provider === "deepseek") {
        return approved.key === "deepseek-v4-pro"
            ? searchable.includes("deepseek") && searchable.includes("pro")
            : searchable.includes("deepseek") && searchable.includes("flash") && !searchable.includes("pro");
    }
    if (approved.provider === "minimax") {
        return searchable.includes("minimax") && (searchable.includes("flash") || searchable.includes("m3.1"));
    }

    return false;
}

function modelKey(value: string | undefined): readonly string[] {
    const normalized = value?.trim().toLowerCase();
    if (!normalized) {
        return [];
    }

    const separator = normalized.lastIndexOf("/");

    return separator >= 0 ? [normalized.slice(separator + 1)] : [normalized];
}

export function reasoningChoices(
    model: AiChatModelChoice | null,
    levels: readonly AiCatalogItem[] | undefined,
): readonly AiReasoningChoice[] {
    if (!model?.supportsReasoning) {
        return [];
    }

    const seen = new Set<string>();
    const catalogChoices = (levels ?? []).flatMap((level) => {
        const value = level.key?.trim();

        if (!value || seen.has(value)) {
            return [];
        }

        seen.add(value);

        return [{ label: level.label?.trim() || value, value }];
    });

    return catalogChoices.length > 0 ? catalogChoices : STANDARD_REASONING_CHOICES;
}

export function defaultReasoningChoice(options: readonly AiReasoningChoice[]): string | undefined {
    return options.find((option) => option.value === "high")?.value ?? options[0]?.value;
}

export function creationModeForFeature(
    kind: AiChatComposerFeatureKind | null | undefined,
): AiChatComposerCreationMode | null {
    if (kind === "image" || kind === "video") {
        return kind;
    }
    if (kind === "podcast") {
        return "audio";
    }

    return null;
}

export function usesChatModel(kind: AiChatComposerFeatureKind | null | undefined): boolean {
    return creationModeForFeature(kind) === null && kind !== "transcription";
}

export function creationModelsForFeature(
    catalog: AiCreationCatalog | undefined,
    kind: AiChatComposerFeatureKind | null | undefined,
): readonly AiCreationModelChoice[] {
    const modeId = creationModeForFeature(kind);

    if (!modeId) {
        return [];
    }

    const mode = catalog?.mediaModes?.find((item) => item.id === modeId);

    if (!mode) {
        return [];
    }

    const seen = new Set<string>();

    return (mode.models ?? [])
        .flatMap((model) => {
            const id = model.id?.trim();
            const logicalId = creationModelLogicalId(model);
            const position = creationModelPosition(modeId, logicalId);

            if (!id || !logicalId || model.enabled === false || seen.has(id) || position === undefined) {
                return [];
            }

            seen.add(id);

            return [
                {
                    position,
                    choice: {
                        id,
                        label: creationModelLabel(
                            modeId,
                            logicalId,
                            model.label?.trim() || model.logicalName?.trim() || id,
                        ),
                        logicalId,
                        model,
                        provider: model.provider?.trim() || undefined,
                    },
                },
            ];
        })
        .sort((left, right) => left.position - right.position)
        .map(({ choice }) => choice);
}

export function resolveCreationModel(
    models: readonly AiCreationModelChoice[],
    params: AiChatComposerFeatureParams,
): AiCreationModelChoice | null {
    const modelId = params.modelId?.trim();
    const modelValue = params.model?.trim().toLowerCase();

    return (
        models.find((model) => modelId && model.id === modelId) ??
        models.find((model) => modelValue && model.logicalId === modelValue) ??
        models.find((model) => modelValue && model.label.trim().toLowerCase() === modelValue) ??
        null
    );
}

export function defaultCreationFeatureParams(
    kind: AiChatComposerFeatureKind,
    model: AiCreationModelChoice | null,
): AiChatComposerFeatureParams {
    return normalizeCreationFeatureParams(kind, {}, model);
}

export function normalizeCreationFeatureParams(
    kind: AiChatComposerFeatureKind,
    params: AiChatComposerFeatureParams,
    model: AiCreationModelChoice | null,
): AiChatComposerFeatureParams {
    if (!model) {
        return {};
    }

    const next: AiChatComposerFeatureParams = {
        model: model.logicalId,
        modelId: model.id,
    };

    for (const parameter of creationParameterDefinitions(model.model, kind)) {
        const value = normalizeParameterValue(parameter, parameterValue(params, parameter.key));

        if (value !== undefined) {
            assignParameterValue(next, parameter.key, value);
        }
    }

    return next;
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

        if (!values || !key || seen.has(key) || !(key in PARAMETER_LABELS)) {
            continue;
        }

        const type = textValue(values.type)?.toLowerCase();
        const rawOptions = optionValues(values.enum ?? values.options ?? values.examples ?? values.presets);
        const boolean = type === "boolean" || key === "audio" || key === "previewMode";
        const numeric =
            !boolean && (key === "duration" || key === "quantity" || type === "integer" || type === "number");
        const options = boolean
            ? [
                  { label: "开启", value: "true" },
                  { label: "关闭", value: "false" },
              ]
            : numeric
              ? numericParameterOptions(key, values, rawOptions, kind)
              : key === "size" && type !== "enum"
                ? IMAGE_SIZE_PRESETS
                : rawOptions.map((option) => ({
                      label: optionLabel(key, option.label, option.value, kind),
                      value: option.value,
                  }));

        if (!boolean && options.length === 0) {
            continue;
        }

        seen.add(key);
        definitions.push({
            defaultValue: defaultParameterValue(values.default),
            key,
            label: PARAMETER_LABELS[key],
            max: numberValue(values.max),
            min: numberValue(values.min),
            options,
            step: numberValue(values.step),
            type: boolean ? "boolean" : numeric ? "integer" : "enum",
        });
    }

    const overrides = creationParameterOverrides(creationModelLogicalId(model));

    if (overrides) {
        for (const definition of definitions) {
            Object.assign(definition, overrides[definition.key]);
        }
    }

    return definitions;
}

function modelSupportsReasoning(model: AiModelCatalogItem): boolean {
    if (hasCapability(model, "reasoning")) {
        return true;
    }

    return containsReasoningKey(model.parameterSchema);
}

function hasCapability(model: AiModelCatalogItem, capability: string): boolean {
    return (model.capabilities ?? []).some((item) => item.trim().toLowerCase() === capability);
}

function containsReasoningKey(value: unknown, depth = 0): boolean {
    if (!value || typeof value !== "object" || depth > 4) {
        return false;
    }
    if (Array.isArray(value)) {
        return value.some((item) => containsReasoningKey(item, depth + 1));
    }

    return Object.entries(value).some(
        ([key, nested]) => /reason|thinking/i.test(key) || containsReasoningKey(nested, depth + 1),
    );
}

function parameterValue(params: AiChatComposerFeatureParams, key: string): unknown {
    const values = params as Record<string, unknown>;

    return values[key === "voiceId" ? "voice" : key];
}

function normalizeParameterValue(
    parameter: AiCreationParameterDefinition,
    value: unknown,
): boolean | number | string | undefined {
    if (parameter.type === "boolean") {
        if (typeof value === "boolean") {
            return value;
        }
        if (value === "true" || value === "false") {
            return value === "true";
        }
        if (typeof parameter.defaultValue === "boolean") {
            return parameter.defaultValue;
        }

        return parameter.options[0]?.value === "true";
    }

    if (parameter.type === "enum") {
        const current = textValue(value);
        const selected =
            current !== undefined && parameter.options.some((option) => option.value === current)
                ? current
                : safeEnumFallback(parameter);

        return parameter.options.find((option) => option.value === selected)?.value ?? safeEnumFallback(parameter);
    }

    const options = parameter.options
        .map((option) => numberValue(option.value))
        .filter((option): option is number => option !== undefined);
    const current = numberValue(value);
    const fallback = safeNumericFallback(parameter, options);

    if (options.length > 0) {
        const withinRange = options.filter(
            (option) =>
                (parameter.min === undefined || option >= parameter.min) &&
                (parameter.max === undefined || option <= parameter.max),
        );
        const candidates = withinRange.length > 0 ? withinRange : options;

        if (current !== undefined) {
            if (options.includes(current)) {
                return current;
            }
            if (
                (parameter.min !== undefined && current < parameter.min) ||
                (parameter.max !== undefined && current > parameter.max)
            ) {
                return fallback ?? candidates[0];
            }

            return nearestNumber(current, candidates);
        }
        if (fallback !== undefined && options.includes(fallback)) {
            return fallback;
        }

        return fallback !== undefined ? nearestNumber(fallback, candidates) : candidates[0];
    }

    const min = parameter.min;
    const max = parameter.max;
    const outOfRange =
        current !== undefined && ((min !== undefined && current < min) || (max !== undefined && current > max));
    const bounded = clampNumber(outOfRange ? (fallback ?? min ?? 0) : (current ?? fallback ?? min ?? 0), min, max);
    const step = parameter.step && parameter.step > 0 ? parameter.step : 1;
    const aligned = min === undefined ? bounded : min + Math.round((bounded - min) / step) * step;

    return Math.round(clampNumber(aligned, min, max));
}

// 分辨率与尺寸缺失时只取最低档，避免默认值落在高扣费档
function safeEnumFallback(parameter: AiCreationParameterDefinition): string | undefined {
    if (parameter.key === "resolution" || parameter.key === "size") {
        return [...parameter.options].sort((left, right) => resolutionCost(left.value) - resolutionCost(right.value))[0]
            ?.value;
    }

    const fallback = textValue(parameter.defaultValue);
    const selected = parameter.options.find((option) => option.value === fallback);

    return selected?.value ?? parameter.options[0]?.value;
}

function resolutionCost(value: string): number {
    const normalized = value.trim().toUpperCase().replace(/[X×]/g, "*");
    const pixelArea = parsePixelArea(normalized);

    if (pixelArea) {
        return pixelArea.width * pixelArea.height;
    }

    return RESOLUTION_RANKS[normalized] ?? Number.MAX_SAFE_INTEGER;
}

const RESOLUTION_RANKS: Readonly<Record<string, number>> = {
    "1K": 1,
    "2K": 2,
    "4K": 4,
    "360P": 1,
    "480P": 2,
    "540P": 3,
    "720P": 4,
    "768P": 5,
    "1080P": 6,
};

function parsePixelArea(value: string): { height: number; width: number } | undefined {
    const [width, height] = value.split("*").map(Number);

    return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { height, width } : undefined;
}

function safeNumericFallback(parameter: AiCreationParameterDefinition, options: readonly number[]): number | undefined {
    const declared = numberValue(parameter.defaultValue);

    if (declared !== undefined && options.includes(declared) && (parameter.key !== "duration" || declared > 0)) {
        return declared;
    }
    if (parameter.key === "duration") {
        return options.includes(4) ? 4 : (options.find((option) => option > 0) ?? options[0]);
    }
    if (parameter.min !== undefined && options.includes(parameter.min)) {
        return parameter.min;
    }

    return options[0];
}

function assignParameterValue(params: AiChatComposerFeatureParams, key: string, value: boolean | number | string) {
    const target = params as Record<string, unknown>;

    if (key === "duration") {
        target.duration = String(value);
        return;
    }
    if (key === "voiceId") {
        target.voice = String(value);
        return;
    }

    target[key] = value;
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
    const step = declaredStep !== undefined && declaredStep >= 1 ? Math.round(declaredStep) : 1;

    if (defaultValue !== undefined) {
        numbers.add(defaultValue);
    }
    if (min !== undefined && max !== undefined && max >= min) {
        const span = max - min;
        const interval =
            span / step + 1 > MAX_NUMERIC_PARAMETER_OPTIONS
                ? Math.ceil(Math.ceil(span / (MAX_NUMERIC_PARAMETER_OPTIONS - 1)) / step) * step
                : step;

        for (let value = min; value <= max; value += interval) {
            numbers.add(value);
        }
        numbers.add(max);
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
        return `${value} ${kind === "image" ? "张" : kind === "video" || kind === "podcast" ? "段" : "条"}`;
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

function nearestNumber(value: number, options: readonly number[]): number {
    return options.reduce((closest, option) =>
        Math.abs(option - value) < Math.abs(closest - value) ? option : closest,
    );
}

function clampNumber(value: number, min: number | undefined, max: number | undefined): number {
    return Math.min(max ?? Number.MAX_SAFE_INTEGER, Math.max(min ?? Number.MIN_SAFE_INTEGER, value));
}
