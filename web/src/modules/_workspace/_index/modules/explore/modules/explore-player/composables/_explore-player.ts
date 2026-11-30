import { useEffect } from "react";

import type { InfiniteData, QueryClient } from "@tanstack/react-query";

import {
    EXPLORE_FEED_QUERY_KEY,
    type ExploreFeed,
    type ExploreItem,
    listExploreFeed,
} from "../../../composables/_explore";

const FEED_LOOKUP_PAGE_LIMIT = 3;

// 播放页优先命中列表缓存，避免打开详情时重复请求整页数据。
export function findCachedExploreItem(queryClient: QueryClient, workId: string): ExploreItem | undefined {
    return collectCachedExploreItems(queryClient).find((item) => item.workId === workId);
}

// 跨分页按 assetId 去重，防止同一素材在多个筛选流里重复出现。
export function collectCachedExploreItems(queryClient: QueryClient): ExploreItem[] {
    const items = new Map<string, ExploreItem>();

    queryClient
        .getQueriesData<InfiniteData<ExploreFeed, string | null>>({ queryKey: EXPLORE_FEED_QUERY_KEY })
        .forEach(([, data]) => {
            data?.pages.forEach((page) => {
                page.items?.forEach((item) => {
                    items.set(item.assetId, item);
                });
            });
        });

    return [...items.values()];
}

// 缓存未命中时最多向前翻三页，避免播放页无限拉取探索流。
export async function findExploreItemByWorkId(workId: string): Promise<ExploreItem | null> {
    let cursor: string | null = null;

    for (let pageIndex = 0; pageIndex < FEED_LOOKUP_PAGE_LIMIT; pageIndex += 1) {
        const feed = await listExploreFeed("ALL", cursor, undefined, workId);
        const match = feed.items?.find((item) => item.workId === workId);

        if (match) {
            return match;
        }
        if (!feed.nextCursor) {
            return null;
        }

        cursor = feed.nextCursor;
    }

    return null;
}

// 探索覆盖层打开时锁定页面滚动，关闭后恢复原 overflow 值。
export function useExploreOverlayBodyLock(): void {
    useEffect(() => {
        const previousOverflow = document.body.style.overflow;

        document.body.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = previousOverflow;
        };
    }, []);
}
