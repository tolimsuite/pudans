const WORK_VISIBILITY_LABELS: Record<string, string> = {
    private: "私密",
    public: "公开",
};

// 举报原因使用固定文案，后端按值记录以便后续统计和审核分流。
export const REPORT_REASON_OPTIONS = [
    { label: "违法违规", value: "违法违规" },
    { label: "色情低俗", value: "色情低俗" },
    { label: "暴力血腥", value: "暴力血腥" },
    { label: "侵犯权益", value: "侵犯权益" },
    { label: "虚假信息", value: "虚假信息" },
    { label: "其他", value: "其他" },
];

// 未知可见范围统一显示“未知”，避免页面出现空白标签。
export function workVisibilityLabel(visibility?: string | null): string {
    return visibility ? (WORK_VISIBILITY_LABELS[visibility] ?? "未知") : "未知";
}

// 只要带模型或生成任务标识就视为 AI 生成内容，用于合规标识。
export function hasAiGenerationEvidence(metadata?: Record<string, unknown> | null): boolean {
    const modelId = metadata?.modelId;
    const taskId = metadata?.generationTaskId;

    return (
        (typeof modelId === "string" && modelId.trim().length > 0) ||
        (typeof taskId === "string" && taskId.trim().length > 0)
    );
}

// 提示词只从元数据读取，空值不伪造，避免详情页展示占位文案。
export function resolveWorkPrompt(metadata?: Record<string, unknown> | null): string | undefined {
    const prompt = metadata?.prompt;

    return typeof prompt === "string" && prompt.trim().length > 0 ? prompt.trim() : undefined;
}
