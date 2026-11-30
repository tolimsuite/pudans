import {
    type MemoryRetrievalResult,
    type UnderstandingMap,
    type UnderstandingStatus,
    axiosInstance,
} from "@pudans-dev/api-client";
import { useQuery } from "@tanstack/react-query";

import { csrfHeaders } from "@/modules/_auth/composables/_auth-login";
import { formatDateTime } from "@/modules/_workspace/_console/composables/_format";

const UNDERSTANDING_API_ROOT = "/apis/api.pudans.tolim.cn/v1alpha1";
const UNDERSTANDING_STALE_TIME = 30_000;
const MEMORY_RETRIEVAL_LIMIT = 10;
const EMPTY_DIMENSION_STATE = "暂无相关记忆。";
const MAP_QUERY_KEY = ["index", "deep-understanding", "map"] as const;
const STATUS_QUERY_KEY = ["index", "deep-understanding", "status"] as const;

const REASON_CODE_LABELS: Record<string, string> = {
    "ai-model-default-missing": "未配置默认模型",
    "ai-model-capability-missing": "默认模型缺少所需能力",
    "ai-model-not-found": "默认模型不存在",
    "ai-model-unavailable": "默认模型不可用",
    "memory-embedding-channel-unavailable": "Embedding 渠道不可用",
    "memory-embedding-credential-missing": "Embedding 凭据缺失",
    "memory-embedding-model-not-configured": "未配置 Embedding 模型",
    "memory-embedding-not-configured": "未配置向量模型",
    "memory-embedding-protocol-unsupported": "Embedding 协议不支持",
    "memory-extraction-ready": "抽取模型已就绪",
    "memory-vector-extension-missing": "未安装 pgvector 扩展",
    "memory-vector-probe-failed": "向量能力探测失败",
    "memory-vector-ready": "向量空间已就绪",
    "memory-vector-search-unavailable": "向量检索不可用",
    "memory-vector-space-disabled": "向量空间已停用",
    "memory-vector-space-not-found": "向量空间不存在",
    "memory-vector-space-not-configured": "未配置向量空间",
    "memory-vector-type-missing": "缺少 vector 类型",
    "understanding-extraction-probe-failed": "抽取能力探测失败",
    "understanding-vector-probe-failed": "向量能力探测失败",
};

const MEMORY_WARNING_LABELS: Record<string, string> = {
    "memory-pool-safety-filtered": "公共记忆中可能含敏感信息的内容已过滤。",
    "memory-vector-search-unavailable": "向量检索暂不可用，已降级为词法检索。",
};

const MEMORY_TYPE_LABELS: Record<string, string> = {
    conversation: "对话",
    creation: "创作",
    fact: "事实",
    intent: "意图",
    preference: "偏好",
    project: "项目",
    subject: "主体",
};

const MEMORY_SOURCE_KIND_LABELS: Record<string, string> = {
    agent_run: "智能体运行",
};

const MEMORY_SOURCE_STATUS_LABELS: Record<string, string> = {
    indexed: "已索引",
};

export type UnderstandingDimensionView = {
    averageConfidence?: number;
    description?: string;
    dimension: string;
    emptyState: string;
    label: string;
    lastUpdatedAt?: string;
    memoryCount: number;
};

export type UnderstandingEngineTone = "error" | "idle" | "ready" | "warning";

export type UnderstandingEngineState = {
    detail?: string;
    label: string;
    tone: UnderstandingEngineTone;
};

async function getUnderstandingMap(): Promise<UnderstandingMap> {
    return (await axiosInstance.get<UnderstandingMap>(`${UNDERSTANDING_API_ROOT}/understanding/-/map`)).data;
}

async function getUnderstandingStatus(): Promise<UnderstandingStatus> {
    return (await axiosInstance.get<UnderstandingStatus>(`${UNDERSTANDING_API_ROOT}/understanding/-/status`)).data;
}

// 地图数据变化慢，30 秒内复用缓存，避免画布和助手同时重复请求。
export function useUnderstandingMapQuery() {
    return useQuery({
        queryFn: getUnderstandingMap,
        queryKey: MAP_QUERY_KEY,
        staleTime: UNDERSTANDING_STALE_TIME,
    });
}

export function useUnderstandingStatusQuery() {
    return useQuery({
        queryFn: getUnderstandingStatus,
        queryKey: STATUS_QUERY_KEY,
        staleTime: UNDERSTANDING_STALE_TIME,
    });
}

// 检索固定带回证据且限制 10 条，避免助手一次拉回整库记忆。
export async function queryUnderstandingMemories(query: string): Promise<MemoryRetrievalResult> {
    const normalized = query.trim();

    if (!normalized) {
        throw new Error("请输入要检索的记忆问题。");
    }

    const response = await axiosInstance.post<MemoryRetrievalResult>(
        `${UNDERSTANDING_API_ROOT}/understanding/-/query`,
        {
            includeEvidence: true,
            maxItems: MEMORY_RETRIEVAL_LIMIT,
            query: normalized,
        },
        { headers: csrfHeaders() },
    );

    return response.data;
}

// 丢弃空维度名，补齐标签与空态文案，保证画布可直接渲染。
export function toUnderstandingDimensions(map?: UnderstandingMap): UnderstandingDimensionView[] {
    return (map?.dimensions ?? []).flatMap((entry) => {
        const dimension = entry.dimension?.trim();

        if (!dimension) {
            return [];
        }

        return [
            {
                averageConfidence: entry.averageConfidence,
                description: entry.description?.trim() || undefined,
                dimension,
                emptyState: entry.emptyState?.trim() || EMPTY_DIMENSION_STATE,
                label: entry.label?.trim() || dimension,
                lastUpdatedAt: entry.lastUpdatedAt,
                memoryCount: entry.memoryCount ?? 0,
            },
        ];
    });
}

// 未知原因码保留原值，便于排查后端新增状态。
function reasonLabel(code?: string | null): string | undefined {
    const normalized = code?.trim();

    return normalized ? (REASON_CODE_LABELS[normalized] ?? normalized) : undefined;
}

// 未配置状态必须显式标注，避免把“未就绪”误读为“无原因”。
function reasonDetail(label: string, configured: boolean, code?: string | null): string {
    const normalized = code?.trim();
    const stateLabel = reasonLabel(normalized) ?? "原因未返回";
    const codeSuffix = normalized && stateLabel !== normalized ? `（${normalized}）` : "";

    return `${label}：${stateLabel}${codeSuffix}${configured ? "" : "，未就绪"}`;
}

// 抽取与向量任一缺失都降级为警告，状态缺失则不推断为就绪。
export function toUnderstandingEngineState(status?: UnderstandingStatus): UnderstandingEngineState {
    if (!status) {
        return {
            detail: "状态接口未返回探测结果。",
            label: "理解能力状态不可用",
            tone: "idle",
        };
    }

    const extraction = status.extractionConfigured;
    const vector = status.vectorConfigured;

    if (typeof extraction !== "boolean" || typeof vector !== "boolean") {
        return {
            detail: "状态接口未返回完整的抽取与向量配置结果。",
            label: "理解能力状态信息不完整",
            tone: "warning",
        };
    }

    const checkedAt = status.checkedAt ? `检查于 ${formatDateTime(status.checkedAt)}` : undefined;
    const detail = [
        reasonDetail("抽取", extraction, status.extractionReasonCode),
        reasonDetail("向量", vector, status.vectorReasonCode),
        checkedAt,
    ]
        .filter(Boolean)
        .join("；");

    if (extraction && vector) {
        return { detail, label: "抽取与向量检索就绪", tone: "ready" };
    }

    if (extraction) {
        return { detail, label: "抽取就绪 · 向量检索不可用", tone: "warning" };
    }

    if (vector) {
        return { detail, label: "向量检索就绪 · 记忆抽取未配置", tone: "warning" };
    }

    return { detail, label: "理解能力尚未配置", tone: "idle" };
}

export function formatConfidence(value?: number | null): string {
    if (value === undefined || value === null || !Number.isFinite(value)) {
        return "—";
    }

    return `${Math.round(value * 100)}%`;
}

export function memoryNamespaceLabel(namespace?: string | null): string {
    if (namespace === "pool") {
        return "公共记忆";
    }

    if (namespace === "personal") {
        return "个人记忆";
    }

    return namespace?.trim() || "记忆范围未知";
}

export function memoryTypeLabel(
    memoryType: string | null | undefined,
    dimensions: readonly UnderstandingDimensionView[],
): string {
    const normalized = memoryType?.trim();

    if (!normalized) {
        return "未标注类型";
    }

    return (
        dimensions.find((dimension) => dimension.dimension === normalized)?.label ??
        MEMORY_TYPE_LABELS[normalized] ??
        normalized
    );
}

export function memoryWarningLabel(warning: string): string {
    return MEMORY_WARNING_LABELS[warning] ?? reasonLabel(warning) ?? warning;
}

export function memorySourceKindLabel(sourceKind?: string | null): string {
    const normalized = sourceKind?.trim();

    if (!normalized) {
        return "来源";
    }

    return MEMORY_SOURCE_KIND_LABELS[normalized] ?? normalized;
}

export function memorySourceStatusLabel(status?: string | null): string {
    const normalized = status?.trim();

    if (!normalized) {
        return "状态未知";
    }

    return MEMORY_SOURCE_STATUS_LABELS[normalized] ?? normalized;
}
