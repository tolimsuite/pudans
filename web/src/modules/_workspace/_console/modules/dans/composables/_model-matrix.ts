import type { AiChannel, AiChannelModel, AiDefaultModel, AiModel, AiProviderModelDescriptor } from "./_dans";
import { modelAdaptationStatus, modelDescription, modelLabel, modelProvider, modelTypeOf } from "./_model-meta";

export type ModelMatrixRow = {
    availableRouteCount: number;
    adaptationStatus?: string;
    capabilities: Record<string, unknown>;
    contextWindow?: number;
    description?: string;
    displayName: string;
    enabled: boolean;
    id: string;
    logicalName: string;
    maxOutputTokens?: number;
    modelId: string;
    modelType: string;
    parameterSchema?: Record<string, unknown>;
    persistedModel?: AiModel;
    provider: string;
    providerLabel: string;
    routeProviders: string[];
    toggleable: boolean;
};

export type ModelMatrixMetrics = {
    defaultRoutes: number;
    defaultsConfigured: boolean;
    enabled: number;
    routes: number;
    total: number;
};

type ModelMatrixInput = {
    catalogModels: AiProviderModelDescriptor[];
    channels: AiChannel[];
    isOfficial: (provider?: string, modelKey?: string) => boolean;
    models: AiModel[];
    routes: AiChannelModel[];
};

const PROVIDER_LABELS: Record<string, string> = {
    dashscope: "DashScope",
    deepseek: "DeepSeek",
    minimax: "MiniMax",
    tokenhub: "腾讯云 TokenHub",
};

const MODALITY_LABELS: Record<string, string> = {
    audio: "音频",
    chat: "文本",
    embedding: "向量化",
    image: "图像",
    rerank: "重排",
    "3d": "3D",
    unknown: "未声明",
    video: "视频",
};

const TYPE_ORDER = ["chat", "video", "image", "audio", "embedding", "rerank", "3d", "unknown"];

const PROVIDER_ORDER = ["deepseek", "minimax", "dashscope", "tokenhub"];

export const MODEL_MATRIX_MODALITY_OPTIONS = [
    { label: "全部模态", value: "all" },
    { label: "文本", value: "chat" },
    { label: "视频", value: "video" },
    { label: "图像", value: "image" },
    { label: "音频", value: "audio" },
];

export function matrixModalityLabel(code: string): string {
    return MODALITY_LABELS[code] ?? code;
}

function normalizedProvider(provider: string): string {
    return provider.trim().toLowerCase();
}

export function providerLabel(provider: string): string {
    const normalized = normalizedProvider(provider);
    if (!normalized) {
        return "未知服务商";
    }

    return PROVIDER_LABELS[normalized] ?? provider.trim();
}

function modelKey(provider: string, modelId: string): string {
    return `${normalizedProvider(provider)}/${modelId.trim().toLowerCase()}`;
}

function catalogModelId(model: AiModel): string {
    const catalog = model.capabilities ? modelCapabilityCatalog(model) : undefined;
    if (catalog && typeof catalog.model === "string" && catalog.model.trim()) {
        return catalog.model.trim();
    }
    const logicalName = model.logicalName?.trim() ?? "";
    const separator = logicalName.indexOf("/");
    if (separator >= 0) {
        return logicalName.slice(separator + 1) || model.id;
    }

    return logicalName || model.id;
}

function modelCapabilityCatalog(model: AiModel): Record<string, unknown> | undefined {
    for (const capability of Object.values(model.capabilities ?? {})) {
        if (isRecord(capability) && isRecord(capability.catalog)) {
            return capability.catalog;
        }
    }

    return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isToggleable(model: AiProviderModelDescriptor): boolean {
    const status = model.adaptationStatus?.toUpperCase();

    return status !== "PLACEHOLDER" && status !== "RETIRED";
}

function descriptorCapabilities(model: AiProviderModelDescriptor): Record<string, unknown> {
    if (!model.modelType) {
        return {};
    }

    return {
        [model.modelType]: {
            catalog: model.catalog ?? {},
            description: model.description,
            features: model.features ?? [],
            modalities: {
                input: model.inputModalities ?? [],
                output: model.outputModalities ?? [],
            },
            parameterSchema: model.parameterSchema ?? {},
            source: model.source ?? "provider-documented",
            type: model.modelType,
        },
    };
}

function persistedCapabilities(model: AiModel, modelType: string): Record<string, unknown> {
    if (model.capabilities && Object.keys(model.capabilities).length > 0) {
        return model.capabilities;
    }
    if (!modelType || modelType === "unknown") {
        return {};
    }

    return { [modelType]: { type: modelType } };
}

function routeIndex(routes: AiChannelModel[], channels: AiChannel[]) {
    const activeChannelIds = new Set(
        channels.filter((channel) => channel.status === "active").map((channel) => channel.id),
    );
    const providersByChannel = new Map<string, string>();
    for (const channel of channels) {
        if (channel.id && channel.provider) {
            providersByChannel.set(channel.id, channel.provider);
        }
    }
    const routesByModel = new Map<string, AiChannelModel[]>();
    for (const route of routes) {
        if (!route.modelId) {
            continue;
        }
        const current = routesByModel.get(route.modelId) ?? [];
        current.push(route);
        routesByModel.set(route.modelId, current);
    }

    return { activeChannelIds, providersByChannel, routesByModel };
}

function routeSummary(
    persistedModel: AiModel | undefined,
    index: ReturnType<typeof routeIndex>,
): { availableRouteCount: number; routeProviders: string[] } {
    const routes = persistedModel ? (index.routesByModel.get(persistedModel.id) ?? []) : [];
    const providers = new Set<string>();
    let availableRouteCount = 0;
    for (const route of routes) {
        if (!route.enabled || !route.channelId || !index.activeChannelIds.has(route.channelId)) {
            continue;
        }
        availableRouteCount += 1;
        const provider = route.channelId ? index.providersByChannel.get(route.channelId) : undefined;
        if (provider) {
            providers.add(providerLabel(provider));
        }
    }

    return { availableRouteCount, routeProviders: [...providers] };
}

export function buildModelMatrixRows({
    catalogModels,
    channels,
    isOfficial,
    models,
    routes,
}: ModelMatrixInput): ModelMatrixRow[] {
    const index = routeIndex(routes, channels);
    const persistedByKey = new Map<string, AiModel>();
    const catalogKeys = new Set(catalogModels.map((model) => modelKey(model.provider, model.modelId)));
    for (const model of models) {
        const provider = modelProvider(model);
        const modelId = catalogModelId(model);
        const key = modelKey(provider, modelId);
        const existing = persistedByKey.get(key);
        if (!existing || (existing.status !== "active" && model.status === "active")) {
            persistedByKey.set(key, model);
        }
    }

    const rows: ModelMatrixRow[] = catalogModels
        .filter((model) => isOfficial(model.provider, model.modelId))
        .map((model) => {
            const key = modelKey(model.provider, model.modelId);
            const persistedModel = persistedByKey.get(key);
            const modelType = model.modelType ?? (persistedModel ? modelTypeOf(persistedModel) : "unknown");
            const toggleable = isToggleable(model);
            const displayName = persistedModel?.displayName?.trim() || model.displayName?.trim() || model.modelId;
            const route = routeSummary(persistedModel, index);

            return {
                availableRouteCount: route.availableRouteCount,
                adaptationStatus: model.adaptationStatus,
                capabilities: persistedModel
                    ? persistedCapabilities(persistedModel, modelType)
                    : descriptorCapabilities(model),
                contextWindow: persistedModel?.contextWindow ?? model.contextWindow,
                description: persistedModel?.description?.trim() || model.description,
                displayName,
                enabled: toggleable && (persistedModel ? persistedModel.status === "active" : model.enabled === true),
                id: persistedModel?.id ?? `catalog:${model.provider}:${model.modelId}`,
                logicalName: persistedModel?.logicalName?.trim() || `${model.provider}/${model.modelId}`,
                maxOutputTokens: persistedModel?.maxOutputTokens ?? model.maxOutputTokens,
                modelId: model.modelId,
                modelType,
                parameterSchema: persistedModel?.parameterSchema ?? model.parameterSchema,
                persistedModel,
                provider: model.provider,
                providerLabel: model.providerDisplayName?.trim() || providerLabel(model.provider),
                routeProviders: route.routeProviders,
                toggleable,
            };
        });

    const addedKeys = new Set<string>();
    for (const model of models) {
        const provider = modelProvider(model);
        const modelId = catalogModelId(model);
        if (!isOfficial(provider, modelId)) {
            continue;
        }
        const key = modelKey(provider, modelId);
        if (catalogKeys.has(key) || addedKeys.has(key)) {
            continue;
        }
        const adaptationStatus = modelAdaptationStatus(model)?.toUpperCase();
        if (adaptationStatus === "RETIRED" || adaptationStatus === "PLACEHOLDER") {
            continue;
        }
        addedKeys.add(key);
        const modelType = modelTypeOf(model);
        const route = routeSummary(model, index);
        rows.push({
            availableRouteCount: route.availableRouteCount,
            adaptationStatus,
            capabilities: persistedCapabilities(model, modelType),
            contextWindow: model.contextWindow,
            description: modelDescription(model),
            displayName: modelLabel(model),
            enabled: model.status === "active",
            id: model.id,
            logicalName: model.logicalName?.trim() || `${provider}/${modelId}`,
            maxOutputTokens: model.maxOutputTokens,
            modelId,
            modelType,
            parameterSchema: model.parameterSchema,
            persistedModel: model,
            provider,
            providerLabel: providerLabel(provider),
            routeProviders: route.routeProviders,
            toggleable: adaptationStatus !== "RETIRED" && adaptationStatus !== "PLACEHOLDER",
        });
    }

    return rows.sort((left, right) => {
        const enabledOrder = Number(right.enabled) - Number(left.enabled);
        if (enabledOrder !== 0) {
            return enabledOrder;
        }
        const typeOrder =
            (TYPE_ORDER.indexOf(left.modelType) < 0 ? TYPE_ORDER.length : TYPE_ORDER.indexOf(left.modelType)) -
            (TYPE_ORDER.indexOf(right.modelType) < 0 ? TYPE_ORDER.length : TYPE_ORDER.indexOf(right.modelType));
        if (typeOrder !== 0) {
            return typeOrder;
        }
        const leftProvider = normalizedProvider(left.provider);
        const rightProvider = normalizedProvider(right.provider);
        const providerOrder =
            (PROVIDER_ORDER.indexOf(leftProvider) < 0 ? PROVIDER_ORDER.length : PROVIDER_ORDER.indexOf(leftProvider)) -
            (PROVIDER_ORDER.indexOf(rightProvider) < 0 ? PROVIDER_ORDER.length : PROVIDER_ORDER.indexOf(rightProvider));
        if (providerOrder !== 0) {
            return providerOrder;
        }

        return left.displayName.localeCompare(right.displayName, "zh-CN");
    });
}

export function modelMatrixMetrics(rows: ModelMatrixRow[], defaults: AiDefaultModel[]): ModelMatrixMetrics {
    const enabledRows = rows.filter((row) => row.enabled);
    const visibleModelIds = new Set(rows.flatMap((row) => (row.persistedModel ? [row.persistedModel.id] : [])));
    const configuredDefaults = defaults.filter((entry) => entry.modelId && visibleModelIds.has(entry.modelId));

    return {
        defaultRoutes: configuredDefaults.length,
        defaultsConfigured: configuredDefaults.length > 0,
        enabled: enabledRows.length,
        routes: rows.reduce((total, row) => total + row.availableRouteCount, 0),
        total: rows.length,
    };
}

export function modelCreateInput(row: ModelMatrixRow, status: "active" | "disabled") {
    return {
        capabilities: row.capabilities,
        contextWindow: row.contextWindow,
        description: row.description,
        displayName: row.displayName,
        logicalName: row.logicalName,
        maxOutputTokens: row.maxOutputTokens,
        parameterSchema: row.parameterSchema,
        status,
    };
}

export function catalogModelCreateInput(model: AiProviderModelDescriptor, status: "active" | "disabled") {
    return {
        capabilities: descriptorCapabilities(model),
        contextWindow: model.contextWindow,
        description: model.description,
        displayName: model.displayName?.trim() || model.modelId,
        logicalName: `${model.provider}/${model.modelId}`,
        maxOutputTokens: model.maxOutputTokens,
        parameterSchema: model.parameterSchema,
        status,
    };
}
