"use client";

import { type InfiniteData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { listMyConversationSessions } from "@/modules/_workspace/_index/composables/_conversation";
import {
    type WorkspaceAssetKind,
    type WorkspaceAssetSource,
    getWorkspaceAssetFacets,
    listWorkspaceAssets,
} from "@/modules/_workspace/_index/composables/_workspace-assets";

import {
    ASSET_CHAT_SESSIONS_QUERY_KEY,
    ASSET_FACETS_QUERY_KEY,
    ASSET_PAGE_SIZE,
    CHAT_SESSION_LIMIT,
    MEMORY_PAGE_SIZE,
    SUBJECT_PAGE_SIZE,
    listMyWorkspaceSubjects,
    listWorkspaceMemories,
    workspaceAssetItemsQueryKey,
    workspaceMemoriesQueryKey,
    workspaceSubjectsQueryKey,
} from "./_library-data";

const LIST_STALE_TIME = 30_000;

type WorkspaceAssetPageData = Awaited<ReturnType<typeof listWorkspaceAssets>>;
type WorkspaceSubjectPageData = Awaited<ReturnType<typeof listMyWorkspaceSubjects>>;

export function useWorkspaceAssetItemsQuery(
    kind: WorkspaceAssetKind,
    source: WorkspaceAssetSource | "all",
    keyword: string,
    enabled = true,
) {
    return useInfiniteQuery<
        WorkspaceAssetPageData,
        Error,
        InfiniteData<WorkspaceAssetPageData, string | null>,
        ReturnType<typeof workspaceAssetItemsQueryKey>,
        string | null
    >({
        enabled,
        queryFn: ({ pageParam }) =>
            listWorkspaceAssets({
                cursor: pageParam,
                kind,
                limit: ASSET_PAGE_SIZE,
                q: keyword,
                source: source === "all" ? undefined : source,
            }),
        initialPageParam: null as string | null,
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? null,
        queryKey: workspaceAssetItemsQueryKey(kind, source, keyword),
        staleTime: LIST_STALE_TIME,
    });
}

export function useWorkspaceAssetFacetsQuery() {
    return useQuery({
        queryFn: getWorkspaceAssetFacets,
        queryKey: ASSET_FACETS_QUERY_KEY,
        staleTime: LIST_STALE_TIME,
    });
}

export function useWorkspaceChatSessionsQuery() {
    return useQuery({
        queryFn: () => listMyConversationSessions(CHAT_SESSION_LIMIT),
        queryKey: ASSET_CHAT_SESSIONS_QUERY_KEY,
        staleTime: LIST_STALE_TIME,
    });
}

export function useWorkspaceMemoriesQuery(layer: string) {
    return useQuery({
        queryFn: () =>
            listWorkspaceMemories({
                layer: layer === "all" ? undefined : layer,
                limit: MEMORY_PAGE_SIZE,
            }),
        queryKey: workspaceMemoriesQueryKey(layer),
        staleTime: LIST_STALE_TIME,
    });
}

export function useWorkspaceSubjectsQuery() {
    return useInfiniteQuery<
        WorkspaceSubjectPageData,
        Error,
        InfiniteData<WorkspaceSubjectPageData, string | null>,
        ReturnType<typeof workspaceSubjectsQueryKey>,
        string | null
    >({
        queryFn: ({ pageParam }) =>
            listMyWorkspaceSubjects({
                cursor: pageParam,
                limit: SUBJECT_PAGE_SIZE,
            }),
        initialPageParam: null as string | null,
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? null,
        queryKey: workspaceSubjectsQueryKey(SUBJECT_PAGE_SIZE),
        staleTime: LIST_STALE_TIME,
    });
}
