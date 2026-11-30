import {
    AI_CHAT_TOOL_LABELS,
    type AiChatComposerCapsule,
    type AiChatComposerFeatureParams,
} from "../components/ai-chat-composer/chat-input-types";

export const DEFAULT_DANS_PREFILL_NOTICE = "已为您载入同款参数，可直接生成";

export type DansComposerPrefill = {
    capsule: AiChatComposerCapsule;
    id: string;
    notice?: string;
    params: AiChatComposerFeatureParams;
    prompt: string;
};

const PREFILL_STORAGE_KEY = "pudans.index.dans.prefill";
let pendingPrefill: DansComposerPrefill | null = null;

export function saveDansComposerPrefill(prefill: DansComposerPrefill): boolean {
    const normalized = normalizePrefill(prefill);

    if (!normalized) {
        return false;
    }

    // 内存兜底保证同一标签页内的路由跳转不依赖存储可用性。
    pendingPrefill = normalized;

    try {
        window.sessionStorage.setItem(PREFILL_STORAGE_KEY, JSON.stringify(normalized));
        return true;
    } catch {
        return false;
    }
}

export function readDansComposerPrefill(): DansComposerPrefill | null {
    if (pendingPrefill) {
        return pendingPrefill;
    }
    if (typeof window === "undefined") {
        return null;
    }

    try {
        const raw = window.sessionStorage.getItem(PREFILL_STORAGE_KEY);

        return raw ? parsePrefill(raw) : null;
    } catch {
        return null;
    }
}

export function clearDansComposerPrefill(): boolean {
    pendingPrefill = null;

    try {
        window.sessionStorage.removeItem(PREFILL_STORAGE_KEY);
        return true;
    } catch {
        return false;
    }
}

function parsePrefill(raw: string): DansComposerPrefill | null {
    const parsed: unknown = JSON.parse(raw);

    if (!isRecord(parsed)) {
        return null;
    }

    const capsule = isRecord(parsed.capsule) ? parsed.capsule : null;
    const kind = capsule?.kind;
    const prompt = text(parsed.prompt);

    if ((kind !== "image" && kind !== "video") || !prompt) {
        return null;
    }

    const params = isRecord(parsed.params) ? parsed.params : {};

    return {
        capsule: {
            id: text(capsule?.id) ?? `asset-remix-${kind}`,
            kind,
            label: text(capsule?.label) ?? AI_CHAT_TOOL_LABELS[kind],
        },
        id: text(parsed.id) ?? `asset-remix-${kind}`,
        notice: text(parsed.notice) ?? DEFAULT_DANS_PREFILL_NOTICE,
        params: prefillParams(kind, params),
        prompt,
    };
}

function normalizePrefill(prefill: DansComposerPrefill): DansComposerPrefill | null {
    const kind = prefill.capsule.kind;

    if (kind !== "image" && kind !== "video") {
        return null;
    }

    return {
        capsule: {
            id: text(prefill.capsule.id) ?? `asset-remix-${kind}`,
            kind,
            label: text(prefill.capsule.label) ?? AI_CHAT_TOOL_LABELS[kind],
        },
        id: text(prefill.id) ?? `asset-remix-${kind}`,
        notice: text(prefill.notice) ?? DEFAULT_DANS_PREFILL_NOTICE,
        params: prefillParams(kind, prefill.params as unknown as Record<string, unknown>),
        prompt: text(prefill.prompt) ?? `生成同款${kind === "image" ? "图片" : "视频"}`,
    };
}

function prefillParams(kind: "image" | "video", params: Record<string, unknown>): AiChatComposerFeatureParams {
    const resolution = text(params.resolution) ?? (kind === "image" ? "1024*1024" : "720p");
    const result: AiChatComposerFeatureParams = {
        background: text(params.background) ?? "auto",
        model: text(params.model) ?? (kind === "image" ? "qwen-image-2.0-pro" : "wan3.0-video"),
        modelId: text(params.modelId),
        quantity: positiveInteger(params.quantity) ?? 1,
        ratio: text(params.ratio) ?? (kind === "image" ? "1:1" : "16:9"),
        resolution,
        size: text(params.size) ?? (kind === "image" ? "1024*1024" : "1280*720"),
    };

    if (kind === "video") {
        result.duration = text(params.duration) ?? "5";
    }

    return result;
}

function positiveInteger(value: unknown): number | undefined {
    return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

function text(value: unknown): string | undefined {
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
