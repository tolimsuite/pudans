"use client";

import { useMemo } from "react";

import { useQuery } from "@tanstack/react-query";

import { type AiOfficialModel, listOfficialModelMatrix } from "./_dans";
import { AI_OFFICIAL_MODELS_KEY } from "./_query-keys";

type OfficialMatcher = (provider?: string, modelKey?: string) => boolean;

function normalized(value?: string): string {
    return value?.trim().toLowerCase() ?? "";
}

// 空上游键集合表示该供应商下该能力的模型全部属于官方矩阵。
function officialMatcher(items: AiOfficialModel[]): OfficialMatcher {
    const byProvider = new Map<string, { all: boolean; keys: Set<string> }>();
    for (const item of items) {
        const provider = normalized(item.provider);
        if (!provider) {
            continue;
        }
        const entry = byProvider.get(provider) ?? { all: false, keys: new Set<string>() };
        const keys = item.upstreamModelKeys ?? [];
        if (keys.length === 0) {
            entry.all = true;
        } else {
            for (const key of keys) {
                entry.keys.add(normalized(key));
            }
        }
        byProvider.set(provider, entry);
    }

    return (provider, modelKey) => {
        const entry = byProvider.get(normalized(provider));
        if (!entry) {
            return false;
        }

        return entry.all || entry.keys.has(normalized(modelKey));
    };
}

export function useOfficialModels() {
    const matrixQuery = useQuery({ queryFn: listOfficialModelMatrix, queryKey: AI_OFFICIAL_MODELS_KEY });
    const isOfficial = useMemo(() => officialMatcher(matrixQuery.data ?? []), [matrixQuery.data]);
    const isOfficialLogicalName = useMemo<OfficialMatcher>(
        () => (logicalName) => {
            const value = logicalName?.trim() ?? "";
            const separator = value.indexOf("/");

            return separator > 0 ? isOfficial(value.slice(0, separator), value.slice(separator + 1)) : false;
        },
        [isOfficial],
    );

    return {
        error: matrixQuery.error,
        isOfficial,
        isOfficialLogicalName,
        loading: matrixQuery.isPending,
        refetch: matrixQuery.refetch,
        refreshing: matrixQuery.isFetching,
    };
}
