import type {
    AiCatalogItem,
    AiChatCatalog,
    AiCreationCatalog,
    AiCreationModel,
    AiModelCatalogItem,
} from "@pudans-dev/api-client";
import { apiClient, axiosInstance } from "@pudans-dev/api-client";

import { AI_CHAT_CATALOG_QUERY_KEY } from "@/modules/_workspace/_console/modules/dans/composables/_query-keys";

import {
    type AiCreationParameterDefinition,
    creationModelLogicalId,
    creationParameterDefinitions,
    safeVideoResolution,
} from "../../composables/_creation-parameters";
import type { AiChatComposerFeatureKind, AiChatComposerFeatureParams } from "./chat-input-types";

export type { AiCreationParameterDefinition };
export { creationParameterDefinitions };

export { AI_CHAT_CATALOG_QUERY_KEY };

const API_ROOT = "/apis/api.pudans.tolim.cn/v1alpha1";

export const AI_SKILLS_QUERY_KEY = ["ai", "catalog", "skills"] as const;

export type AiSkillItem = {
    capability?: string;
    description?: string;
    enabled?: boolean;
    group?: string;
    key: string;
    kind?: string;
    label: string;
};

export async function getAiChatCatalog(): Promise<AiChatCatalog> {
    return (await apiClient.aiCatalog.getAiChatCatalog()).data;
}

// 技能目录由后端注册表提供，前端只负责按分组渲染。
export async function listAiSkills(): Promise<AiSkillItem[]> {
    return (await axiosInstance.get<AiSkillItem[]>(`${API_ROOT}/catalogs/-/skills`)).data;
}

export type AiChatComposerCreationMode = "audio" | "image" | "video";

export type AiChatModelChoice = {
    badge?: string;
    default?: boolean;
    description?: string;
    id: string;
    label: string;
    logicalName?: string;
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

const STANDARD_REASONING_CHOICES: readonly AiReasoningChoice[] = [
    { label: "低", standard: true, value: "low" },
    { label: "中", standard: true, value: "medium" },
    { label: "高", standard: true, value: "high" },
    { label: "极高", standard: true, value: "xhigh" },
    { label: "最高", standard: true, value: "max" },
];

export function chatModelChoices(catalog: AiChatCatalog | undefined): readonly AiChatModelChoice[] {
    if (!catalog) {
        return [];
    }

    const defaultModelId = catalog.defaultModelId?.trim();
    const seen = new Set<string>();
    const choices = (catalog.models ?? []).flatMap((model): AiChatModelChoice[] => {
        const id = model.id?.trim();

        if (!id || seen.has(id)) {
            return [];
        }

        seen.add(id);
        const logicalName = model.logicalName?.trim();
        const provider = logicalName?.includes("/") ? logicalName.slice(0, logicalName.indexOf("/")) : "";
        const selected = id === defaultModelId;

        return [
            {
                badge: selected ? "默认" : undefined,
                default: selected,
                description: model.description?.trim() || undefined,
                id,
                label: model.displayName?.trim() || logicalName || id,
                logicalName: logicalName || undefined,
                provider,
                supportsReasoning: modelSupportsReasoning(model),
            },
        ];
    });

    return choices.sort((left, right) => {
        const defaultOrder = Number(right.default === true) - Number(left.default === true);

        return defaultOrder || left.label.localeCompare(right.label, "zh-CN");
    });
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
    return creationModeForFeature(kind) === null;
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

    const defaultModelId = mode.defaultModelId?.trim();
    const seen = new Set<string>();
    const choices = (mode.models ?? []).flatMap((model) => {
        const id = model.id?.trim();
        const logicalId = creationModelLogicalId(model);

        if (!id || !logicalId || model.enabled === false || seen.has(id)) {
            return [];
        }

        seen.add(id);

        return [
            {
                id,
                label: model.label?.trim() || model.logicalName?.trim() || id,
                logicalId,
                model,
                provider: model.provider?.trim() || undefined,
            },
        ];
    });

    return defaultModelId
        ? choices.sort((left, right) => Number(right.id === defaultModelId) - Number(left.id === defaultModelId))
        : choices;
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
        const value = normalizeParameterValue(parameter, parameterValue(params, parameter.key), kind);

        if (value !== undefined) {
            assignParameterValue(next, parameter.key, value);
        }
    }

    return next;
}

function modelSupportsReasoning(model: AiModelCatalogItem): boolean {
    return model.supportsReasoning === true;
}

function parameterValue(params: AiChatComposerFeatureParams, key: string): unknown {
    const values = params as Record<string, unknown>;

    return values[key === "voiceId" ? "voice" : key];
}

function normalizeParameterValue(
    parameter: AiCreationParameterDefinition,
    value: unknown,
    kind: AiChatComposerFeatureKind,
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
                : safeEnumFallback(parameter, kind);

        return (
            parameter.options.find((option) => option.value === selected)?.value ?? safeEnumFallback(parameter, kind)
        );
    }

    if (parameter.type === "text") {
        return textValue(value) ?? textValue(parameter.defaultValue);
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
    const clamped = clampNumber(aligned, min, max);

    return parameter.type === "number" ? Math.round(clamped * 100) / 100 : Math.round(clamped);
}

// 分辨率与尺寸缺失时只取最低档，避免默认值落在高扣费档
function safeEnumFallback(
    parameter: AiCreationParameterDefinition,
    kind: AiChatComposerFeatureKind,
): string | undefined {
    if (parameter.key === "resolution" && kind === "video") {
        return safeVideoResolution(
            parameter.options.map((option) => option.value),
            textValue(parameter.defaultValue),
        );
    }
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

function nearestNumber(value: number, options: readonly number[]): number {
    return options.reduce((closest, option) =>
        Math.abs(option - value) < Math.abs(closest - value) ? option : closest,
    );
}

function clampNumber(value: number, min: number | undefined, max: number | undefined): number {
    return Math.min(max ?? Number.MAX_SAFE_INTEGER, Math.max(min ?? Number.MIN_SAFE_INTEGER, value));
}
