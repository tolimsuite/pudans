import { axiosInstance } from "@pudans-dev/api-client";

import { csrfHeaders } from "@/modules/_auth/composables/_auth-login";
import type { AiChatComposerFeatureKind } from "@/modules/_workspace/_index/components/ai-chat-composer/chat-input-types";

const API_ROOT = "/apis/api.pudans.tolim.cn/v1alpha1";

export type DansRecommendationMode = "chat" | "work";

export type Recommendation = {
    prompt: string;
    skillId?: string;
    skillKind?: AiChatComposerFeatureKind;
    skillLabel?: string;
    title?: string;
};

export const FALLBACK_RECOMMENDATIONS: readonly Recommendation[] = [{ prompt: "帮我写一段工作总结" }];

// 推荐词由后端从配置池随机抽取，进入页面或切换模式时重新请求。
export async function getDansRecommendations(mode: DansRecommendationMode): Promise<Recommendation[]> {
    const response = await axiosInstance.get<{ items?: Recommendation[] }>(`${API_ROOT}/dans/-/recommendations`, {
        params: { mode },
    });

    return response.data.items ?? [];
}

export type GeneratedDocument = {
    assetId: string;
    contentType: string;
    name: string;
    size: number;
    storageFileId: string;
};

// 文档生成把模型输出保存为可下载的 Markdown 资产，并可写入指定会话记录。
export async function generateDansDocument(input: {
    modelId?: string;
    prompt: string;
    sessionId?: string;
    title?: string;
}): Promise<GeneratedDocument> {
    const response = await axiosInstance.post<GeneratedDocument>(`${API_ROOT}/documents/-/generate`, input, {
        headers: csrfHeaders(),
    });

    return response.data;
}
