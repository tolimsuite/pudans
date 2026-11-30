type Meta = {
    label: string;
    theme: "danger" | "default" | "primary" | "success" | "warning";
};

const SANDBOX_STATUSES: Record<string, Meta> = {
    cancelled: { label: "已取消", theme: "default" },
    expired: { label: "已过期", theme: "danger" },
    failed: { label: "失败", theme: "danger" },
    provisioning: { label: "创建中", theme: "warning" },
    ready: { label: "已就绪", theme: "success" },
    requested: { label: "已请求", theme: "primary" },
    resuming: { label: "恢复中", theme: "warning" },
    running: { label: "运行中", theme: "success" },
    snapshotting: { label: "快照中", theme: "warning" },
    stopped: { label: "已停止", theme: "default" },
};

const OPERATION_STATUSES: Record<string, Meta> = {
    failed: { label: "失败", theme: "danger" },
    running: { label: "执行中", theme: "primary" },
    succeeded: { label: "成功", theme: "success" },
    timed_out: { label: "超时", theme: "warning" },
};

const PROVIDER_LABELS: Record<string, string> = {
    agentrun: "AgentRun",
    e2b: "E2B",
};

export const SANDBOX_PROVIDER_OPTIONS = [
    { label: PROVIDER_LABELS.agentrun, value: "agentrun" },
    { label: PROVIDER_LABELS.e2b, value: "e2b" },
] as const;

const OPERATION_TYPE_LABELS: Record<string, string> = {
    download: "文件下载",
    exec: "命令执行",
    upload: "文件上传",
};

export const SANDBOX_POLL_STATUSES = new Set([
    "provisioning",
    "ready",
    "requested",
    "resuming",
    "running",
    "snapshotting",
]);

// 状态与中文文案、主题色集中映射，避免各页面各自维护一套。
export function sandboxStatusMeta(status?: string): Meta {
    return SANDBOX_STATUSES[status ?? ""] ?? { label: status || "未知", theme: "default" };
}

// 操作状态复用同一套主题，未知状态保留原始值便于排查。
export function sandboxOperationStatusMeta(status?: string): Meta {
    return OPERATION_STATUSES[status ?? ""] ?? { label: status || "未知", theme: "default" };
}

// 供应商只展示两个已接入的运行时，其余保留原始标识。
export function sandboxProviderLabel(provider?: string): string {
    if (!provider) {
        return "未填写";
    }

    return PROVIDER_LABELS[provider.toLowerCase()] ?? provider;
}

// 只有运行中的沙箱可停止，避免对已停止实例重复发命令。
export function sandboxCanStop(status?: string): boolean {
    return status === "ready" || status === "running";
}

// 只有 stopped 状态可恢复，其余状态恢复会被后端拒绝。
export function sandboxCanResume(status?: string): boolean {
    return status === "stopped";
}

// 执行命令只对已就绪或运行中的沙箱开放，其余状态由后端拒绝。
export function sandboxCanExec(status?: string): boolean {
    return status === "ready" || status === "running";
}

// 操作类型只翻译已知审计动作，未知值保留原始标识便于排查。
export function sandboxOperationTypeLabel(operationType?: string): string {
    if (!operationType) {
        return "未填写";
    }

    return OPERATION_TYPE_LABELS[operationType.toLowerCase()] ?? operationType;
}

// 已取消或过期的沙箱不再提供销毁入口。
export function sandboxCanDestroy(status?: string): boolean {
    return Boolean(status) && status !== "cancelled" && status !== "expired";
}
