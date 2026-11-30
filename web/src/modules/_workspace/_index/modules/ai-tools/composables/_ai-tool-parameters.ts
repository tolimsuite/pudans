import type { MockModelCapability } from "@/demo/_demo-model-registry";
import {
    defaultModelFor,
    durationOptionsFor,
    findModel,
    modelLabelOf,
    modelsFor,
    normalizeFeatureParams,
    quantityOptionsFor,
    ratioOptionsFor,
    resolutionOptionsFor,
} from "@/demo/_demo-model-registry";

import type { AiTool, AiToolParameter, AiToolParameterOption } from "./_ai-tool-catalog";

function parameterKeyOf(tool: AiTool, source: AiToolParameter["dynamicSource"]): string {
    return tool.parameters.find((parameter) => parameter.dynamicSource === source)?.key ?? "";
}

function modelParameterOf(tool: AiTool): AiToolParameter | undefined {
    return tool.parameters.find((parameter) => parameter.modelKind);
}

export function currentModel(tool: AiTool, parameters: Record<string, string>): MockModelCapability | undefined {
    const modelParameter = modelParameterOf(tool);

    if (!modelParameter?.modelKind) {
        return undefined;
    }

    return (
        findModel(parameters[modelParameter.key], modelParameter.modelKind) ?? defaultModelFor(modelParameter.modelKind)
    );
}

function parseQuantity(value: string | undefined): number | undefined {
    if (!value) {
        return undefined;
    }

    const quantity = Number.parseInt(value.replace(/[^\d]/g, ""), 10);

    return Number.isFinite(quantity) ? quantity : undefined;
}

function resolutionLabel(value: string): string {
    return value.split("*").join(" × ");
}

export function normalizeParameterValues(tool: AiTool, values: Record<string, string>): Record<string, string> {
    const modelParameter = modelParameterOf(tool);

    if (!modelParameter?.modelKind) {
        return values;
    }

    if (modelParameter.modelKind === "tts" || modelParameter.modelKind === "chat") {
        return {
            ...values,
            [modelParameter.key]: (
                findModel(values[modelParameter.key], modelParameter.modelKind) ??
                defaultModelFor(modelParameter.modelKind)
            ).id,
        };
    }

    const normalized = normalizeFeatureParams(modelParameter.modelKind, {
        duration: values[parameterKeyOf(tool, "duration")],
        model: values[modelParameter.key],
        quantity: parseQuantity(values[parameterKeyOf(tool, "quantity")]),
        ratio: values[parameterKeyOf(tool, "ratio")],
        resolution: values[parameterKeyOf(tool, "resolution")],
    });
    const next = { ...values };

    next[modelParameter.key] = normalized.model ?? defaultModelFor(modelParameter.modelKind).id;

    for (const parameter of tool.parameters) {
        switch (parameter.dynamicSource) {
            case "duration":
                if (normalized.duration !== undefined) {
                    next[parameter.key] = normalized.duration;
                }
                break;
            case "quantity":
                if (normalized.quantity !== undefined) {
                    next[parameter.key] = String(normalized.quantity);
                }
                break;
            case "ratio":
                if (normalized.ratio !== undefined) {
                    next[parameter.key] = normalized.ratio;
                }
                break;
            case "resolution":
                if (normalized.resolution !== undefined) {
                    next[parameter.key] = normalized.resolution;
                }
                break;
            default:
                break;
        }
    }

    return next;
}

export function parameterOptions(
    parameter: AiToolParameter,
    model: MockModelCapability | undefined,
): readonly AiToolParameterOption[] {
    switch (parameter.dynamicSource) {
        case "model":
            return parameter.modelKind
                ? modelsFor(parameter.modelKind)
                      .filter((entry) => !entry.placeholder)
                      .map((entry) => ({ label: entry.label, value: entry.id }))
                : (parameter.options ?? []);
        case "duration":
            return model
                ? durationOptionsFor(model).map((seconds) => ({ label: `${seconds} 秒`, value: `${seconds}s` }))
                : (parameter.options ?? []);
        case "quantity":
            return model
                ? quantityOptionsFor(model).map((quantity) => ({ label: `${quantity} 张`, value: String(quantity) }))
                : (parameter.options ?? []);
        case "ratio":
            return model
                ? ratioOptionsFor(model).map((ratio) => ({ label: ratio, value: ratio }))
                : (parameter.options ?? []);
        case "resolution":
            return model
                ? resolutionOptionsFor(model).map((resolution) => ({
                      label: resolutionLabel(resolution),
                      value: resolution,
                  }))
                : (parameter.options ?? []);
        default:
            return parameter.options ?? [];
    }
}

export function parameterDefaults(tool: AiTool): Record<string, string> {
    const defaults = Object.fromEntries(tool.parameters.map((parameter) => [parameter.key, parameter.defaultValue]));

    return normalizeParameterValues(tool, defaults);
}

export function parameterSummary(tool: AiTool, parameters: Record<string, string>): string {
    const model = currentModel(tool, parameters);

    return tool.parameters
        .map((parameter) => {
            const value = parameters[parameter.key] ?? parameter.defaultValue;

            if (parameter.dynamicSource === "model" && parameter.modelKind) {
                const selected = findModel(value, parameter.modelKind) ?? defaultModelFor(parameter.modelKind);

                return `${parameter.label}：${modelLabelOf(selected.id) ?? selected.label}`;
            }

            const option = parameterOptions(parameter, model).find((candidate) => candidate.value === value);

            return `${parameter.label}：${option?.label ?? value}`;
        })
        .join("；");
}
