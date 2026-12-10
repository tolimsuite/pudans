const DASHSCOPE_MODEL_KEYS = new Set(
    [
        "qwen3.7-max",
        "qwen3.7-plus",
        "qwen3.7-flash",
        "qwen3.7-text-embedding",
        "qwen3.7-text-embedding-flash",
        "qwen3.7-text-rerank",
        "qwen-image-2.0-pro",
        "qwen-image-3.0-pro",
        "wan3.0-video",
        "wan3.0-video-prime",
        "happywan-prime",
        "qwen-audio-3.1-tts-plus",
        "qwen-audio-3.1-tts-flash",
    ].map(normalizeModelKey),
);

const MINIMAX_MODEL_KEYS = new Set(
    [
        "MiniMax-H3-Image",
        "MiniMax-H3-Image-Highspeed",
        "MiniMax-H3",
        "MiniMax-M3.1-Flash",
        "MiniMax-H3-Lite",
        "MiniMax-H3-Max",
        "MiniMax-H3-Highspeed",
    ].map(normalizeModelKey),
);

function normalizeModelKey(value?: string): string {
    return value?.trim().toLowerCase() ?? "";
}

// 主模型矩阵与渠道模型页共用当前读取白名单。
export function modelVisibleForProvider(provider: string, modelKey?: string): boolean {
    const normalizedProvider = normalizeModelKey(provider);
    const normalizedModel = normalizeModelKey(modelKey);
    if (normalizedProvider === "dashscope") {
        return DASHSCOPE_MODEL_KEYS.has(normalizedModel);
    }
    if (normalizedProvider === "minimax") {
        return MINIMAX_MODEL_KEYS.has(normalizedModel);
    }

    return true;
}

export function modelVisibleForLogicalName(logicalName?: string): boolean {
    const normalizedLogicalName = normalizeModelKey(logicalName);
    const separator = normalizedLogicalName.indexOf("/");
    if (separator <= 0) {
        return false;
    }

    return modelVisibleForProvider(
        normalizedLogicalName.slice(0, separator),
        normalizedLogicalName.slice(separator + 1),
    );
}

export function priceRuleVisibleForAllowlist(targetType?: string, targetKey?: string): boolean {
    if (targetType !== "model") {
        return true;
    }

    return modelVisibleForLogicalName(targetKey);
}
