export type GenerationStatusTheme = "danger" | "default" | "primary" | "success" | "warning";

// 任务状态覆盖排队、分发、执行、归档和终态，未知值回退原文。
const TASK_STATUS_LABELS: Record<string, string> = {
    archiving: "归档中",
    cancelled: "已取消",
    dispatching: "分发中",
    downloading: "下载中",
    failed: "失败",
    provider_running: "供应商运行中",
    queued: "排队中",
    retry_queued: "重试排队",
    succeeded: "成功",
};

// 尝试状态只反映单次供应商调用阶段，不等同于整个任务状态。
const ATTEMPT_STATUS_LABELS: Record<string, string> = {
    cancelled: "已取消",
    failed: "失败",
    requesting: "请求中",
    running: "运行中",
    submitted: "已提交",
    succeeded: "成功",
};

// 登记状态说明归档文件与逻辑资产的对应进度。
const REGISTRATION_STATE_LABELS: Record<string, string> = {
    "not-archived": "未归档",
    registered: "已登记",
    "registration-pending": "登记待完成",
};

// 保证列表和详情使用一致的中文状态文案。
export function generationTaskStatusLabel(status?: string | null): string {
    return status ? (TASK_STATUS_LABELS[status] ?? status) : "未知";
}

// 让任务状态在列表和详情中保持相同的颜色语义。
export function generationTaskStatusTheme(status?: string | null): GenerationStatusTheme {
    if (status === "failed" || status === "cancelled") {
        return "danger";
    }
    if (status === "succeeded") {
        return "success";
    }
    if (status === "retry_queued") {
        return "warning";
    }
    if (status === "queued" || !status) {
        return "default";
    }

    return "primary";
}

// 保证尝试记录的状态文案与任务状态一致。
export function generationTaskAttemptStatusLabel(status?: string | null): string {
    return status ? (ATTEMPT_STATUS_LABELS[status] ?? status) : "未知";
}

// 让尝试状态在任务详情中保持相同的颜色语义。
export function generationTaskAttemptStatusTheme(status?: string | null): GenerationStatusTheme {
    if (status === "failed" || status === "cancelled") {
        return "danger";
    }
    if (status === "succeeded") {
        return "success";
    }
    if (!status) {
        return "default";
    }

    return "primary";
}

// 向运营说明生成结果是否已登记为资产。
export function generationTaskRegistrationStateLabel(state?: string | null): string {
    return state ? (REGISTRATION_STATE_LABELS[state] ?? state) : "未知";
}
