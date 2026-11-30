import {
    type AiCreationCatalog,
    type AiCreationMediaMode,
    type GenerationTaskResultView,
    type GenerationTaskStatusView,
    type GenerationTaskSummary,
    apiClient,
    axiosInstance,
} from "@pudans-dev/api-client";
import { useQuery } from "@tanstack/react-query";

import { csrfHeaders } from "@/modules/_auth/composables/_auth-login";

import { uploadWorkspaceAssets } from "../../../composables/_workspace-assets";

const API_ROOT = "/apis/api.pudans.tolim.cn/v1alpha1";
const CREATION_UPLOAD_MODULE = "creation";
const SUPPORTED_OPERATIONS = new Set([
    "text",
    "reference",
    "frame",
    "edit",
    "motion",
    "continue",
    "upscale",
    "watermark",
    "lip_sync",
    "sound_effect",
    "depth_map",
    "speech",
]);

export const CREATION_CATALOG_QUERY_KEY = ["index", "creation-catalog"] as const;
export const CREATION_TASKS_QUERY_KEY = ["index", "creation", "generation-tasks"] as const;

export type CreationApprovedMediaMode = "audio" | "image" | "video";

const CREATION_MODEL_LABELS: Readonly<Record<CreationApprovedMediaMode, Readonly<Record<string, string>>>> = {
    audio: {
        "qwen-audio-3.1-tts-plus": "Qwen-Audio-3.1-TTS",
    },
    image: {
        "minimax-h3-image": "MiniMax Image",
        "qwen-image-2.0-pro": "千问图片编辑",
    },
    video: {
        "wan3.0-video": "万相 3.0",
        "wan3.0-video-prime": "万相 3.0 Prime",
        "minimax-h3": "MiniMax H3",
        "minimax-h3-highspeed": "MiniMax H3 高速版",
        "minimax-h3-lite": "MiniMax H3 轻量版",
        "minimax-h3-max": "MiniMax H3 极速版",
    },
};

// 返回已适配顺序，未列入清单的模型不参与展示。
export function creationModelPosition(
    mediaMode: CreationApprovedMediaMode,
    logicalId: string | null,
): number | undefined {
    const position = logicalId ? Object.keys(CREATION_MODEL_LABELS[mediaMode]).indexOf(logicalId) : -1;

    return position >= 0 ? position : undefined;
}

export function creationModelLabel(
    mediaMode: CreationApprovedMediaMode,
    logicalId: string | null,
    fallback: string,
): string {
    const key = logicalId?.trim().toLowerCase();

    return (key ? CREATION_MODEL_LABELS[mediaMode][key] : undefined) ?? fallback;
}

const MINIMAX_H3_VIDEO_MODEL_IDS = new Set(["minimax-h3", "minimax-h3-highspeed", "minimax-h3-lite", "minimax-h3-max"]);
const WAN_VIDEO_MODEL_IDS = new Set(["wan3.0-video", "wan3.0-video-prime"]);

type CreationParameterOverride = {
    defaultValue?: boolean | number | string;
    max?: number;
    min?: number;
    options?: readonly { label: string; value: string }[];
    step?: number;
};

const MINIMAX_H3_PARAMETER_OVERRIDES: Readonly<Record<string, CreationParameterOverride>> = {
    duration: {
        defaultValue: 4,
        max: 80,
        min: 4,
        options: videoDurationOptions(4, 80),
        step: 1,
    },
    resolution: {
        defaultValue: "768P",
        options: videoResolutionOptions(["768P", "2K"]),
    },
};

const WAN_PARAMETER_OVERRIDES: Readonly<Record<string, CreationParameterOverride>> = {
    duration: {
        defaultValue: 4,
        max: 30,
        min: 2,
        options: videoDurationOptions(2, 30, true),
        step: 1,
    },
    resolution: {
        defaultValue: "720P",
        options: videoResolutionOptions(["480P", "720P", "1080P"]),
    },
};

export type CreationVideoDefaults = {
    duration: number;
    resolution?: string;
};

export function creationVideoDefaults(logicalId: string | null): CreationVideoDefaults {
    const key = logicalId?.trim().toLowerCase() ?? "";

    if (MINIMAX_H3_VIDEO_MODEL_IDS.has(key)) {
        return { duration: 4, resolution: "768P" };
    }
    if (WAN_VIDEO_MODEL_IDS.has(key)) {
        return { duration: 4, resolution: "720P" };
    }

    return { duration: 4 };
}

export function creationParameterOverrides(
    logicalId: string | null,
): Readonly<Record<string, CreationParameterOverride>> | undefined {
    const key = logicalId?.trim().toLowerCase() ?? "";

    if (MINIMAX_H3_VIDEO_MODEL_IDS.has(key)) {
        return MINIMAX_H3_PARAMETER_OVERRIDES;
    }
    if (WAN_VIDEO_MODEL_IDS.has(key)) {
        return WAN_PARAMETER_OVERRIDES;
    }

    return undefined;
}

function videoDurationOptions(
    min: number,
    max: number,
    includeSmartDuration = false,
): readonly { label: string; value: string }[] {
    const values = includeSmartDuration ? [-1] : [];

    for (let value = min; value <= max; value += 1) {
        values.push(value);
    }

    return values.map((value) => ({
        label: value === -1 ? "智能时长" : `${value} 秒`,
        value: String(value),
    }));
}

function videoResolutionOptions(values: readonly string[]): readonly { label: string; value: string }[] {
    return values.map((value) => ({ label: value, value }));
}

const ACTIVE_TASK_STATUSES = new Set([
    "queued",
    "dispatching",
    "provider_running",
    "downloading",
    "archiving",
    "retry_queued",
]);

export function isActiveGenerationTask(task: GenerationTaskSummary): boolean {
    return ACTIVE_TASK_STATUSES.has(task.status ?? "");
}

export function creationModelLogicalId(model: { id?: string; logicalName?: string }): string | null {
    const value = (model.logicalName?.trim() || model.id?.trim() || "").toLowerCase();
    const separator = value.lastIndexOf("/");

    return value ? (separator >= 0 ? value.slice(separator + 1) : value) : null;
}

export type GenerationAspectRatio = {
    width: number;
    height: number;
};

function parseGenerationAspectRatio(value: unknown): GenerationAspectRatio | undefined {
    if (typeof value !== "string") {
        return undefined;
    }

    const [width, height] = value.split(":").map((part) => Number(part.trim()));

    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        return undefined;
    }

    return { width, height };
}

export function resolveGenerationAspectRatio(
    settings: Record<string, object> | undefined,
    mediaType: string | undefined,
): GenerationAspectRatio {
    return (
        parseGenerationAspectRatio(settings?.ratio) ??
        (mediaType === "image" ? { width: 3, height: 4 } : { width: 16, height: 9 })
    );
}

// 生成中的任务保持轮询，完成后停止请求；发现页展示演示作品时可直接关闭查询。
export function useCreationTasks(limit = 24, enabled = true) {
    return useQuery({
        enabled,
        queryFn: () => listMyGenerationTasks(limit),
        queryKey: [...CREATION_TASKS_QUERY_KEY, limit],
        refetchInterval: (query) => {
            const tasks = query.state.data ?? [];

            return tasks.some((task) => ACTIVE_TASK_STATUSES.has(task.status ?? "")) ? 3000 : false;
        },
    });
}

export type CreationSettingValues = {
    audioEnabled: boolean;
    audioSettings: {
        backgroundPrompt?: string;
        language?: string;
        speed: number;
        voiceId?: string;
        volume: number;
    };
    mediaMode: "audio" | "image" | "video";
    multiCamera: boolean;
    operation: string;
    parameterKeys: readonly string[];
    provider?: string;
    quantity: number;
    settings: {
        background: string;
        duration: number;
        previewMode: boolean;
        ratio: string;
        resolution: string;
        size?: string;
    };
};

export type CreationGenerationRequest = {
    files: File[];
    mediaMode: "audio" | "image" | "video";
    modelId: string;
    operation: string;
    prompt: string;
    settings: Record<string, unknown>;
};
// 按操作模式并发取目录再合并，避免单次请求返回全部重数据。
export async function getCreationCatalog(): Promise<AiCreationCatalog> {
    const modes = [...SUPPORTED_OPERATIONS];
    const catalogs = await Promise.all(
        modes.map(async (mode) => (await apiClient.aiCatalog.getAiCreationCatalog({ mode })).data),
    );
    // 后端按模式过滤，合并各模式结果后按标识去重。
    return { mediaModes: mergeMediaModes(catalogs) };
}

type CreationMediaMode = NonNullable<AiCreationCatalog["mediaModes"]>[number];
type CreationModel = NonNullable<CreationMediaMode["models"]>[number];
type CreationCatalogItem = NonNullable<CreationMediaMode["operations"]>[number];

// 各模式目录分别请求，再按 mode、model、operation 标识合并去重。
function mergeMediaModes(catalogs: AiCreationCatalog[]): CreationMediaMode[] {
    const merged = new Map<
        string,
        {
            id: string;
            label?: string;
            models: Map<string, CreationModel>;
            operations: Map<string, CreationCatalogItem>;
            parameterOptions: Map<string, CreationCatalogItem>;
        }
    >();

    for (const catalog of catalogs) {
        for (const mode of catalog.mediaModes ?? []) {
            if (!mode.id) {
                continue;
            }

            const entry = merged.get(mode.id) ?? {
                id: mode.id,
                label: mode.label,
                models: new Map<string, CreationModel>(),
                operations: new Map<string, CreationCatalogItem>(),
                parameterOptions: new Map<string, CreationCatalogItem>(),
            };

            for (const model of mode.models ?? []) {
                if (model.id) {
                    entry.models.set(model.id, model);
                }
            }
            for (const operation of mode.operations ?? []) {
                if (operation.key) {
                    entry.operations.set(operation.key, operation);
                }
            }
            for (const option of mode.parameterOptions ?? []) {
                if (option.key) {
                    entry.parameterOptions.set(option.key, option);
                }
            }

            merged.set(mode.id, entry);
        }
    }

    return [...merged.values()].map((entry) => ({
        id: entry.id,
        label: entry.label,
        models: [...entry.models.values()],
        operations: [...entry.operations.values()],
        parameterOptions: [...entry.parameterOptions.values()],
    }));
}

async function listMyGenerationTasks(limit = 8): Promise<GenerationTaskSummary[]> {
    const response = await axiosInstance.get<{ items?: GenerationTaskSummary[] }>(
        `${API_ROOT}/generationtasks/-/mine`,
        { params: { limit } },
    );

    return response.data.items ?? [];
}

export async function getGenerationTaskResult(taskId: string): Promise<GenerationTaskResultView> {
    return (
        await axiosInstance.get<GenerationTaskResultView>(
            `${API_ROOT}/generationtasks/${encodeURIComponent(taskId)}/result`,
        )
    ).data;
}

export async function getGenerationTaskStatus(taskId: string): Promise<GenerationTaskStatusView> {
    return (
        await axiosInstance.get<GenerationTaskStatusView>(
            `${API_ROOT}/generationtasks/${encodeURIComponent(taskId)}/status`,
        )
    ).data;
}

export async function retryGenerationTask(taskId: string): Promise<GenerationTaskSummary> {
    return (
        await axiosInstance.post<GenerationTaskSummary>(
            `${API_ROOT}/generationtasks/${encodeURIComponent(taskId)}/-/retry`,
            undefined,
            { headers: csrfHeaders() },
        )
    ).data;
}

export function resolveCreationOperation(
    mode: AiCreationMediaMode | undefined,
    toolMode: string,
    hasInput: boolean,
    modelSupportedModes?: readonly string[],
): string | null {
    if (!mode) {
        return null;
    }
    const supported = new Set((mode.operations ?? []).flatMap((item) => (item.key ? [item.key] : [])));

    if (mode.id === "audio") {
        if (toolMode !== "default" || hasInput) {
            return null;
        }
        if (modelSupportedModes?.length && !modelSupportedModes.includes("speech")) {
            return null;
        }

        return supported.size === 0 || supported.has("speech") ? "speech" : null;
    }
    if (toolMode !== "default" && !SUPPORTED_OPERATIONS.has(toolMode)) {
        return null;
    }

    const defaultOperation = mode.id === "image" ? (hasInput ? "edit" : "text") : hasInput ? "reference" : "text";
    const operation = toolMode === "default" ? defaultOperation : toolMode;
    if (modelSupportedModes?.length && !modelSupportedModes.includes(operation)) {
        return null;
    }

    return supported.size === 0 || supported.has(operation) ? operation : null;
}

export function creationSettings(input: CreationSettingValues): Record<string, unknown> {
    const allowed = new Set(input.parameterKeys);
    const settings: Record<string, unknown> = {};
    const put = (key: string, value: unknown) => {
        if (allowed.has(key) && value !== undefined && value !== null) {
            settings[key] = value;
        }
    };

    const resolution = input.settings.resolution.trim();
    const size = input.settings.size?.trim() || resolution;

    if (size) {
        put("size", normalizePixelSize(size));
    }
    if (resolution) {
        put("resolution", input.settings.resolution);
    }
    if (input.operation === "frame") {
        put("ratio", "adaptive");
    } else if (input.settings.ratio) {
        put("ratio", creationRatio(input.operation, input.settings.ratio, input.provider));
    }
    put("duration", input.settings.duration);
    put("background", input.settings.background);
    put("previewMode", input.settings.previewMode);
    put("multiCamera", input.multiCamera);
    put("quantity", input.quantity);
    if (allowed.has("audio")) {
        settings.audio = input.audioEnabled;
    }
    if (input.mediaMode !== "audio" && input.audioEnabled) {
        put("audioSpeed", input.audioSettings.speed);
        put("audioVolume", input.audioSettings.volume);
    }
    if (input.mediaMode === "audio") {
        const voiceId = input.audioSettings.voiceId?.trim();
        const language = speechLanguage(input.audioSettings.language);
        const instruction = input.audioSettings.backgroundPrompt?.trim();

        if (voiceId) {
            put("voiceId", voiceId);
        }
        put("format", "wav");
        put("rate", input.audioSettings.speed);
        put("volume", input.audioSettings.volume);
        if (language) {
            put("language", language);
        }
        if (instruction) {
            put("instruction", instruction);
        }
    }

    return settings;
}

// 界面使用 BCP-47，语音接口只接收短语种代码。
function speechLanguage(language: string | undefined): string | undefined {
    const normalized = language?.trim().toLowerCase();

    return normalized ? normalized.split("-")[0] || undefined : undefined;
}

// MiniMax 文生视频不接受自适应比例，其他模型保留调用方选择。
function creationRatio(operation: string, ratio: string, provider?: string): string {
    return operation === "text" && ratio === "adaptive" && provider?.trim().toLowerCase() === "minimax"
        ? "16:9"
        : ratio;
}

function normalizePixelSize(value: string): string {
    return value.trim().replace(/[xX×]/g, "*");
}

export async function startCreationGeneration(request: CreationGenerationRequest): Promise<GenerationTaskSummary> {
    const inputAssetIds = await uploadWorkspaceAssets(request.files, {
        module: CREATION_UPLOAD_MODULE,
        source: "creation",
    });
    const response = await axiosInstance.post<GenerationTaskSummary>(
        `${API_ROOT}/generationtasks/-/start`,
        {
            inputAssetIds,
            mediaType: request.mediaMode,
            modelId: request.modelId,
            operation: request.operation,
            prompt: request.prompt,
            settings: request.settings,
        },
        {
            headers: {
                "Idempotency-Key": crypto.randomUUID(),
                ...csrfHeaders(),
            },
        },
    );

    if (!response.data.id) {
        throw new Error("生成任务响应缺少任务标识。");
    }

    return response.data;
}
