export type GenerationStatusTheme = "danger" | "default" | "primary" | "success" | "warning";

// 任务处于未终结阶段时后台需要更高频刷新。
const ACTIVE_TASK_STATUSES = new Set([
    "archiving",
    "dispatching",
    "downloading",
    "provider_running",
    "queued",
    "retry_queued",
]);

// 进度来自真实任务阶段，用于前台展示可核对的阶段值而非供应商百分比。
const TASK_PROGRESS: Record<string, number> = {
    archiving: 90,
    cancelled: 100,
    dispatching: 25,
    downloading: 75,
    failed: 100,
    provider_running: 50,
    queued: 10,
    retry_queued: 10,
    succeeded: 100,
};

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

// 常见生成错误码转换成中文，未知错误码保留原文供排查。
const TASK_ERROR_LABELS: Record<string, string> = {
    "generation-provider-rate-limited": "供应商繁忙",
    "generation-provider-request-failed": "供应商请求失败",
    "generation-task-failed": "生成失败",
    "storage-endpoint-forbidden": "存储地址不可用",
};

// 媒体类型与操作码统一转中文，未知值回退原文供排查。
const MEDIA_TYPE_LABELS: Record<string, string> = {
    audio: "音频",
    image: "图片",
    video: "视频",
};

const TASK_OPERATION_LABELS: Record<string, string> = {
    continue: "视频续写",
    edit: "视频编辑",
    frame: "首尾帧",
    motion: "动作迁移",
    reference: "参考生视频",
    speech: "语音合成",
};

// 保证列表和详情使用一致的中文状态文案。
export function generationTaskStatusLabel(status?: string | null): string {
    return status ? (TASK_STATUS_LABELS[status] ?? status) : "未知";
}

// 列表和详情共用同一份错误码中文文案。
export function generationTaskErrorLabel(code?: string | null): string {
    return code ? (TASK_ERROR_LABELS[code] ?? code) : "";
}

export function generationTaskMediaTypeLabel(mediaType?: string | null): string {
    return mediaType ? (MEDIA_TYPE_LABELS[mediaType] ?? mediaType) : "未知";
}

// 文生操作依赖媒体类型才能给出业务口径的生成方式。
export function generationTaskOperationLabel(operation?: string | null, mediaType?: string | null): string {
    if (!operation) {
        return "未知";
    }
    if (operation === "text") {
        return mediaType === "video" ? "文生视频" : "文生图";
    }

    return TASK_OPERATION_LABELS[operation] ?? operation;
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

// 用同一份状态集合驱动前后台轮询判断。
export function isActiveGenerationTaskStatus(status?: string | null): boolean {
    return ACTIVE_TASK_STATUSES.has(status ?? "");
}

// 未知状态返回 0，界面据此不展示虚假进度。
export function generationTaskProgress(status?: string | null): number {
    return TASK_PROGRESS[status ?? ""] ?? 0;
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
