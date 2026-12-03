import type { QueryClient } from "@tanstack/react-query";

import { AI_CAPABILITIES_KEY, AI_CATALOG_TOOLS_KEY, AI_RUNTIME_CATALOG_QUERY_KEYS } from "./_query-keys";

// 模型或能力变更后统一失效管理端能力与前台模型目录缓存。
export async function invalidateAiRuntimeCaches(queryClient: QueryClient): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: AI_CAPABILITIES_KEY }),
        queryClient.invalidateQueries({ queryKey: AI_CATALOG_TOOLS_KEY }),
        ...AI_RUNTIME_CATALOG_QUERY_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    ]);
}
