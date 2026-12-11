import type { AiModel } from "./_dans";

export type ModelType = "chat" | "image" | "video" | "audio" | "embedding" | "3d" | "rerank";

export const MODEL_TYPE_OPTIONS: Array<{ label: string; value: ModelType }> = [
    { label: "对话", value: "chat" },
    { label: "图片", value: "image" },
    { label: "视频", value: "video" },
    { label: "音频", value: "audio" },
    { label: "向量化", value: "embedding" },
    { label: "3D", value: "3d" },
    { label: "重排", value: "rerank" },
];

export const MODEL_TYPE_LABELS: Record<string, string> = Object.fromEntries(
    MODEL_TYPE_OPTIONS.map((option) => [option.value, option.label]),
);

export function capabilityLabel(code?: string): string {
    if (!code) {
        return "未命名能力";
    }

    return MODEL_TYPE_LABELS[code] ?? code;
}

export type ModelTab = "all" | "chat" | "image" | "video" | "audio" | "embedding";

export const MODEL_TABS: ReadonlyArray<{ label: string; value: ModelTab }> = [
    { label: "全部", value: "all" },
    { label: "对话", value: "chat" },
    { label: "图片", value: "image" },
    { label: "视频", value: "video" },
    { label: "音频", value: "audio" },
    { label: "向量化", value: "embedding" },
];

export const MODEL_FEATURE_LABELS: Record<string, string> = {
    tools: "工具调用",
    vision: "视觉识别",
    reasoning: "深度思考",
    "web-search": "联网搜索",
    image: "图片生成",
    video: "视频识别",
    audio: "音频生成",
    "image-generation": "图片生成",
    "image-edit": "图片编辑",
    "video-generation": "视频生成",
    "video-edit": "视频编辑",
    "video-extend": "视频续写",
    "audio-generation": "音频生成",
    "3d-generation": "3D 生成",
    "structured-output": "结构化输出",
    cache: "缓存",
    asr: "语音识别",
};

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringList(value: unknown): string[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return Array.from(new Set(value.filter((item): item is string => typeof item === "string")));
}

export function modelTypeOf(model?: AiModel): string {
    const capabilities = model?.capabilities ?? {};
    const supported = Object.keys(capabilities).find((key) => MODEL_TYPE_LABELS[key]);

    return supported ?? "unknown";
}

export function modelProvider(model?: AiModel): string {
    const catalog = modelCapabilityDetails(model).catalog;
    if (isRecord(catalog)) {
        const provider = catalog.provider;
        if (typeof provider === "string" && provider.trim()) {
            return provider.trim();
        }
    }
    const prefix = model?.logicalName?.split("/")[0]?.trim();

    return prefix || "unknown";
}

export function modelLabel(model?: AiModel): string {
    return model?.displayName ?? model?.logicalName ?? model?.id ?? "未命名模型";
}

export function modelCapabilityCodes(model?: AiModel): string[] {
    return Object.keys(model?.capabilities ?? {});
}

function modelCapabilityDetails(model?: AiModel): UnknownRecord {
    const capabilities = model?.capabilities ?? {};
    const entry = Object.entries(capabilities).find(([key]) => MODEL_TYPE_LABELS[key]);

    return entry && isRecord(entry[1]) ? entry[1] : {};
}

export function modelDescription(model?: AiModel): string | undefined {
    const description = model?.description?.trim();
    if (description) {
        return description;
    }
    const catalog = modelCapabilityDetails(model).catalog;
    if (!isRecord(catalog)) {
        return undefined;
    }
    const catalogDescription = catalog.description;

    return typeof catalogDescription === "string" && catalogDescription.trim() ? catalogDescription.trim() : undefined;
}

export function modelAdaptationStatus(model?: AiModel): string | undefined {
    const catalog = modelCapabilityDetails(model).catalog;
    if (!isRecord(catalog)) {
        return undefined;
    }
    const status = catalog.adaptationStatus;

    return typeof status === "string" && status.trim() ? status.trim() : undefined;
}

export function modelFeatures(model?: AiModel): string[] {
    return stringList(modelCapabilityDetails(model).features);
}

// 上游同步的模型参数只读，自建模型才允许编辑。
export function modelSource(model?: AiModel): string | undefined {
    const source = modelCapabilityDetails(model).source;

    return typeof source === "string" && source.trim() ? source.trim() : undefined;
}

export function modelParameters(model?: AiModel): string[] {
    const schema = model?.parameterSchema;
    if (!isRecord(schema)) {
        return [];
    }

    return stringList(schema.parameters);
}

export function modelProtocols(model?: AiModel): string[] {
    const details = modelCapabilityDetails(model);
    const protocols = stringList(details.protocols);
    if (protocols.length > 0) {
        return protocols;
    }
    const protocol = details.protocol;

    return typeof protocol === "string" && protocol.trim() ? [protocol.trim()] : [];
}

export function modelModalities(model?: AiModel): { input: string[]; output: string[] } {
    const modalities = modelCapabilityDetails(model).modalities;
    if (!isRecord(modalities)) {
        return { input: [], output: [] };
    }

    return { input: stringList(modalities.input), output: stringList(modalities.output) };
}

export function modelCatalogStatus(model?: AiModel): string | undefined {
    const catalog = modelCapabilityDetails(model).catalog;
    if (!isRecord(catalog)) {
        return undefined;
    }
    const status = catalog.status;
    if (typeof status === "string" && status.trim()) {
        return status.trim();
    }
    const adaptationStatus = catalog.adaptationStatus;

    return typeof adaptationStatus === "string" && adaptationStatus.trim() ? adaptationStatus.trim() : undefined;
}

export function modelCatalogCreated(model?: AiModel): number | undefined {
    const catalog = modelCapabilityDetails(model).catalog;
    if (!isRecord(catalog)) {
        return undefined;
    }

    return typeof catalog.created === "number" && catalog.created > 0 ? catalog.created : undefined;
}

const UPSTREAM_STATUS_LABELS: Record<string, string> = {
    online: "在线",
    offline: "离线",
    discontinued: "已下线",
    "pre-offline": "即将下线",
    available: "可用",
    unavailable: "不可用",
    placeholder: "占位",
    retired: "已退役",
};

const PROTOCOL_LABELS: Record<string, string> = {
    "chat-completions": "对话补全",
    embeddings: "向量化",
    images: "图片生成",
    videos: "视频生成",
    audio: "音频生成",
    "3d": "3D 生成",
    rerank: "重排",
};

const MODALITY_LABELS: Record<string, string> = {
    text: "文本",
    image: "图片",
    video: "视频",
    audio: "音频",
    "3d": "3D",
};

const PARAMETER_TYPE_LABELS: Record<string, string> = {
    string: "文本",
    integer: "整数",
    number: "数字",
    boolean: "布尔",
    enum: "枚举",
    array: "数组",
    object: "对象",
};

export function upstreamStatusLabel(status?: string): string {
    return status ? (UPSTREAM_STATUS_LABELS[status.toLowerCase()] ?? status) : "—";
}

export function protocolLabel(protocol: string): string {
    return PROTOCOL_LABELS[protocol] ?? protocol;
}

export function modalityLabel(modality: string): string {
    return MODALITY_LABELS[modality] ?? modality;
}

export function parameterTypeLabel(type?: string): string {
    return type ? (PARAMETER_TYPE_LABELS[type] ?? type) : "未声明";
}

export function mediaTypeLabel(code?: string): string {
    if (!code) {
        return "通用";
    }

    return MODALITY_LABELS[code] ?? MODEL_TYPE_LABELS[code] ?? code;
}

export type ModelParameterDefinition = {
    defaultValue?: string;
    enumValues: string[];
    max?: number;
    min?: number;
    name: string;
    required: boolean;
    type?: string;
};

export type ModelParameterGroup = {
    mediaType?: string;
    parameters: ModelParameterDefinition[];
};

function parameterValueText(value: unknown): string | undefined {
    if (value === undefined || value === null) {
        return undefined;
    }
    if (typeof value === "boolean") {
        return value ? "开启" : "关闭";
    }
    if (typeof value === "string" || typeof value === "number") {
        return String(value);
    }
    if (Array.isArray(value) || isRecord(value)) {
        return JSON.stringify(value);
    }

    return undefined;
}

function optionList(value: unknown): string[] {
    if (typeof value === "string") {
        return value
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean);
    }

    return stringList(value);
}

function parameterDefinitions(container: UnknownRecord): Map<string, UnknownRecord> {
    const definitions = new Map<string, UnknownRecord>();
    for (const key of ["parameters", "params", "properties"]) {
        const value = container[key];
        if (isRecord(value)) {
            for (const [name, definition] of Object.entries(value)) {
                if (isRecord(definition)) {
                    definitions.set(name, definition);
                }
            }
        } else if (Array.isArray(value)) {
            for (const item of value) {
                if (typeof item === "string" && item.trim()) {
                    definitions.set(item.trim(), {});
                } else if (isRecord(item)) {
                    const name = typeof item.key === "string" ? item.key : item.name;
                    if (typeof name === "string" && name.trim()) {
                        definitions.set(name.trim(), item);
                    }
                }
            }
        }
    }

    return definitions;
}

function parameterDefinition(name: string, definition: UnknownRecord): ModelParameterDefinition {
    const enumValues = optionList(definition.enum);
    const options = enumValues.length > 0 ? enumValues : optionList(definition.options);

    return {
        defaultValue: parameterValueText(definition.default),
        enumValues: options,
        max: typeof definition.max === "number" ? definition.max : undefined,
        min: typeof definition.min === "number" ? definition.min : undefined,
        name,
        required: definition.required === true,
        type: typeof definition.type === "string" && definition.type.trim() ? definition.type.trim() : undefined,
    };
}

export function modelParameterGroups(schema?: Record<string, unknown>): ModelParameterGroup[] {
    if (!isRecord(schema)) {
        return [];
    }
    const rootDefinitions = parameterDefinitions(schema);
    const groups: ModelParameterGroup[] = [];
    if (isRecord(schema.mediaTypes)) {
        for (const [mediaType, media] of Object.entries(schema.mediaTypes)) {
            if (!isRecord(media)) {
                continue;
            }
            const definitions = new Map(rootDefinitions);
            parameterDefinitions(media).forEach((definition, name) => definitions.set(name, definition));
            if (definitions.size === 0) {
                continue;
            }
            groups.push({
                mediaType,
                parameters: [...definitions].map(([name, definition]) => parameterDefinition(name, definition)),
            });
        }
    }
    if (groups.length === 0 && rootDefinitions.size > 0) {
        groups.push({
            parameters: [...rootDefinitions].map(([name, definition]) => parameterDefinition(name, definition)),
        });
    }

    return groups;
}

export function formatTokenLimit(value?: number | null): string {
    if (!value || value <= 0) {
        return "—";
    }
    if (value >= 1_048_576) {
        return `${Number((value / 1_048_576).toFixed(1))}M`;
    }
    if (value >= 1_024) {
        return `${Math.round(value / 1_024)}K`;
    }

    return String(value);
}
