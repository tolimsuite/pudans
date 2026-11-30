type MemoryDisplayTheme = "danger" | "default" | "primary" | "success" | "warning";

type MemoryDisplayMeta = {
    label: string;
    theme: MemoryDisplayTheme;
};

const MEMORY_STATUSES: Record<string, MemoryDisplayMeta> = {
    approved: { label: "已审核", theme: "primary" },
    candidate: { label: "候选待审核", theme: "warning" },
    published: { label: "已发布", theme: "success" },
    rejected: { label: "已拒绝", theme: "danger" },
    superseded: { label: "已替代", theme: "default" },
};

export const MEMORY_POOL_STATUS_OPTIONS = [
    { label: MEMORY_STATUSES.candidate.label, value: "candidate" },
    { label: MEMORY_STATUSES.approved.label, value: "approved" },
    { label: MEMORY_STATUSES.published.label, value: "published" },
    { label: MEMORY_STATUSES.rejected.label, value: "rejected" },
    { label: MEMORY_STATUSES.superseded.label, value: "superseded" },
] as const;

const MEMORY_TYPES: Record<string, string> = {
    conversation: "对话",
    creation: "创作",
    fact: "事实",
    intent: "意图",
    observation: "观察",
    policy: "规则",
    preference: "偏好",
    process: "流程",
    project: "项目",
    requirement: "需求",
    subject: "主体",
};

const MEMORY_LAYERS: Record<string, string> = {
    L1: "个人记忆",
    L2: "个人记忆",
    L3: "个人记忆",
    L4: "全局记忆池",
};

const MEMORY_SCOPES: Record<string, string> = {
    global: "全局",
    owner: "个人",
    platform: "平台",
    workspace: "工作区",
};

const MEMORY_SAFETY_CLASSES: Record<string, MemoryDisplayMeta> = {
    general: { label: "通用", theme: "success" },
    sensitive: { label: "敏感", theme: "danger" },
};

const MEMORY_JOB_TYPES: Record<string, string> = {
    conversation_extract: "会话记忆抽取",
    memory_cleanup: "记忆清理",
    memory_embedding: "向量嵌入",
    memory_extraction: "记忆抽取",
    memory_review: "记忆审核",
    memory_vector_sync: "向量同步",
    pool_consolidate: "记忆池整合",
};

const MEMORY_JOB_STATUSES: Record<string, MemoryDisplayMeta> = {
    completed: { label: "已完成", theme: "success" },
    failed: { label: "失败", theme: "danger" },
    queued: { label: "排队中", theme: "default" },
    running: { label: "执行中", theme: "primary" },
    succeeded: { label: "已成功", theme: "success" },
};

const MEMORY_VECTOR_STATUSES: Record<string, MemoryDisplayMeta> = {
    active: { label: "已启用", theme: "success" },
    building: { label: "构建中", theme: "warning" },
    disabled: { label: "已停用", theme: "default" },
    missing: { label: "缺失", theme: "danger" },
    ready: { label: "已就绪", theme: "primary" },
};

const MEMORY_METRICS: Record<string, string> = {
    cosine: "余弦",
    dot: "点积",
    euclidean: "欧氏",
};

const MEMORY_STORAGE_TYPES: Record<string, string> = {
    halfvec: "半精度向量",
    pgvector: "PostgreSQL 向量",
    vector: "向量",
};

// 未映射的枚举值回退为原始标识，兼容后端新增取值。
function labelOf(labels: Record<string, string>, value?: string): string {
    return value ? (labels[value] ?? value) : "未知";
}

// 未识别的带主题枚举按默认样式展示原文，避免误用语义色。
function metaOf(metas: Record<string, MemoryDisplayMeta>, value?: string): MemoryDisplayMeta {
    return value ? (metas[value] ?? { label: value, theme: "default" }) : { label: "未知", theme: "default" };
}

// 记忆池状态覆盖候选、审核、发布和终态，未知值保留原文。
export function memoryStatusMeta(status?: string): MemoryDisplayMeta {
    return metaOf(MEMORY_STATUSES, status);
}

// 记忆类型统一使用中文名称，未知类型保留原始标识。
export function memoryTypeLabel(memoryType?: string): string {
    return labelOf(MEMORY_TYPES, memoryType);
}

// 个人记忆的三个层级都显示为个人记忆，L4 表示全局记忆池。
export function memoryLayerLabel(layer?: string): string {
    return labelOf(MEMORY_LAYERS, layer);
}

// 作用范围区分平台、工作区和个人，未知值保留原文。
export function memoryScopeLabel(scopeType?: string): string {
    return labelOf(MEMORY_SCOPES, scopeType);
}

// 安全等级用颜色突出敏感记忆，审核和发布入口会据此禁用。
export function memorySafetyMeta(safetyClass?: string): MemoryDisplayMeta {
    return metaOf(MEMORY_SAFETY_CLASSES, safetyClass);
}

// 任务类型覆盖会话抽取和记忆池维护流程，未知值保留原文。
export function memoryJobTypeLabel(jobType?: string): string {
    return labelOf(MEMORY_JOB_TYPES, jobType);
}

// 任务状态覆盖排队、执行和终态，未知值保留原文。
export function memoryJobStatusMeta(status?: string): MemoryDisplayMeta {
    return metaOf(MEMORY_JOB_STATUSES, status);
}

// 向量空间状态反映索引可用性，未知值保留原文。
export function memoryVectorStatusMeta(status?: string): MemoryDisplayMeta {
    return metaOf(MEMORY_VECTOR_STATUSES, status);
}

// 度量方式统一翻译为中文，未知值保留原文。
export function memoryMetricLabel(metric?: string): string {
    return labelOf(MEMORY_METRICS, metric);
}

// 存储类型只翻译已接入的向量存储，未知值保留原文。
export function memoryStorageTypeLabel(storageType?: string): string {
    return labelOf(MEMORY_STORAGE_TYPES, storageType);
}
