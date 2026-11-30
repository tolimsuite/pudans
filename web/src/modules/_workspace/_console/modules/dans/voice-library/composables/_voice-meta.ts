import type { VoiceProfile } from "../../composables/_dans";

export type VoiceTagTheme = "danger" | "default" | "primary" | "success" | "warning";

const KIND_LABELS: Record<string, string> = {
    CLONED: "克隆音色",
    DESIGNED: "设计音色",
    SYSTEM: "系统音色",
};

const STATUS_META: Record<string, { label: string; theme: VoiceTagTheme }> = {
    ACTIVE: { label: "已启用", theme: "success" },
    ARCHIVED: { label: "已归档", theme: "default" },
    DISABLED: { label: "已停用", theme: "default" },
    PENDING: { label: "待审核", theme: "warning" },
    REJECTED: { label: "已拒绝", theme: "danger" },
};

const VISIBILITY_LABELS: Record<string, string> = {
    private: "私有",
    public: "公开",
    workspace: "工作区",
};

const PROVIDER_LABELS: Record<string, string> = {
    dashscope: "阿里云百炼",
    minimax: "MiniMax",
    openai: "OpenAI",
    qwen: "通义千问",
};

const OWNER_LABELS: Record<string, string> = {
    "chen.yu": "陈宇",
    demo: "演示用户",
    "li.lingbo": "李凌波",
    "lin.xiao": "林晓",
    system: "系统",
    "wang.nan": "王楠",
    "zhao.min": "赵敏",
};

// 未知类型回退原始值，便于发现后端新增分类。
export function voiceKindLabel(kind?: string): string {
    return KIND_LABELS[kind ?? ""] ?? kind ?? "未知类型";
}

// 状态主题集中定义，未知状态保留原值以暴露数据问题。
export function voiceStatusMeta(status?: string): { label: string; theme: VoiceTagTheme } {
    return STATUS_META[status ?? ""] ?? { label: status ?? "未知状态", theme: "default" };
}

// 可见性文案允许回退原始值，避免新增范围在界面缺失。
export function voiceVisibilityLabel(visibility?: string): string {
    return VISIBILITY_LABELS[visibility ?? ""] ?? visibility ?? "未设置";
}

// 厂商名称集中映射，保持列表与详情叫法一致。
export function voiceProviderLabel(provider?: string): string {
    return PROVIDER_LABELS[provider ?? ""] ?? provider ?? "未配置";
}

// 演示账号显示姓名，其他标识保留原值便于追溯。
export function voiceOwnerLabel(ownerId?: string): string {
    return OWNER_LABELS[ownerId ?? ""] ?? ownerId ?? "未知";
}

// 元数据文本先过滤空白，避免详情出现空占位。
export function voiceMetaText(voice: VoiceProfile | undefined, key: string): string | undefined {
    const value = voice?.metadata?.[key];

    return typeof value === "string" && value.trim() ? value : undefined;
}

// 只接受有限数值，防止异常元数据干扰展示。
export function voiceMetaNumber(voice: VoiceProfile | undefined, key: string): number | undefined {
    const value = voice?.metadata?.[key];

    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

// 归档音色禁止试听，且仅接受受控协议地址，避免不可信音频源。
export function voicePreviewUrl(voice: VoiceProfile): string | undefined {
    if (voice.status === "ARCHIVED") {
        return undefined;
    }
    const value = voice.metadata?.previewUrl;
    if (typeof value !== "string") {
        return undefined;
    }
    const url = value.trim();
    if (url.startsWith("/") || /^https?:\/\//i.test(url) || url.startsWith("blob:")) {
        return url;
    }

    return undefined;
}

// 按音色来源生成说明，缺少关键信息时提示待补充。
export function voiceSummary(voice: VoiceProfile): string {
    if (voice.kind === "DESIGNED") {
        return voice.designPrompt?.trim() || "尚未填写音色设计描述。";
    }
    if (voice.kind === "CLONED") {
        return voice.sourceAssetId ? `由音频资产 ${voice.sourceAssetId} 克隆。` : "尚未关联克隆样本。";
    }

    return "平台提供的公共系统音色。";
}
