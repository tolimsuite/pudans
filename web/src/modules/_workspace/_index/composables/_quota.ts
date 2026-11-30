import { type AiQuotaSnapshot, apiClient } from "@pudans-dev/api-client";

export const INDEX_QUOTA_QUERY_KEY = ["index", "quota", "snapshot"] as const;

export async function getIndexQuotaSnapshot(): Promise<AiQuotaSnapshot> {
    return (await apiClient.aiQuota.getAiQuotaSnapshot()).data;
}
