import type { AiCreationModel } from "@pudans-dev/api-client";

import type { AiChatComposerFeatureKind } from "../components/ai-chat-composer/chat-input-types";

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

const BACKGROUND_LABELS: Record<string, string> = {
    auto: "自动",
    transparent: "透明",
};

const RATIO_LABELS: Record<string, string> = {
    adaptive: "自适应",
    auto: "自动",
};

const MAX_NUMERIC_PARAMETER_OPTIONS = 100;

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

        if (!boolean && options.length === 0) {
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
            type: boolean ? "boolean" : numeric ? "integer" : "enum",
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
        const value =
            definition.type === "boolean"
                ? declared !== undefined
                    ? declared === true
                    : definition.options[0]?.value === "true"
                : (declared ?? definition.options[0]?.value);

        if (value !== undefined && value !== "") {
            settings[definition.key] =
                definition.type === "integer" && typeof value === "string" ? Number(value) : value;
        }
    }

    return settings;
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
