"use client";

import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { type InfiniteData, useInfiniteQuery } from "@tanstack/react-query";
import { BrowseGalleryIcon, RefreshIcon, SearchErrorIcon } from "tdesign-icons-react";
import { Button, Loading } from "tdesign-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatCount } from "@/modules/_workspace/_console/composables/_format";
import { INDEX_PAGE_KEYS, indexPageHref } from "@/routes/(_workspace)/(_index)/paths";

import {
    AI_CHAT_TOOL_LABELS,
    type AiChatComposerFeatureParams,
} from "../../components/ai-chat-composer/chat-input-types";
import {
    DEFAULT_DANS_PREFILL_NOTICE,
    type DansComposerPrefill,
    saveDansComposerPrefill,
} from "../../composables/_dans-prefill";
import { ExploreCard } from "./components/explore-card";
import { ExploreDetailModal } from "./components/explore-detail-modal";
import {
    EXPLORE_FEED_QUERY_KEY,
    EXPLORE_MEDIA_TABS,
    type ExploreFeed,
    type ExploreItem,
    type ExploreMediaType,
    listExploreFeed,
} from "./composables/_explore";
import styles from "./styles/explore-view.module.css";

const SKELETON_CARDS = 6;

type ExploreStatePanelProps = {
    action?: ReactNode;
    copy: string;
    icon: ReactNode;
    title: string;
    tone?: "alert" | "status";
};

function ExploreStatePanel({ action, copy, icon, title, tone = "status" }: ExploreStatePanelProps) {
    // 空态、错误与加载提示复用同一套布局，只替换图标和文案。
    return (
        <div className={styles.statePanel} role={tone}>
            <span aria-hidden className={styles.stateIcon}>
                {icon}
            </span>
            <span className={styles.stateTitle}>{title}</span>
            <span className={styles.stateCopy}>{copy}</span>
            {action}
        </div>
    );
}

function ExploreSkeletonGrid() {
    // 首屏用骨架卡占位，避免出现整页白屏。
    return (
        <div aria-hidden className={styles.workGrid}>
            {Array.from({ length: SKELETON_CARDS }, (_, index) => (
                <div className={styles.skeletonCard} key={index}>
                    <span className={styles.skeletonCover} />
                    <span className={styles.skeletonBody}>
                        <span className={styles.skeletonTitle} />
                        <span className={styles.skeletonLine} />
                        <span className={styles.skeletonLineShort} />
                        <span className={styles.skeletonFooter}>
                            <span className={styles.skeletonLineShort} />
                            <span className={styles.skeletonLineShort} />
                        </span>
                    </span>
                </div>
            ))}
        </div>
    );
}

export function ExploreView() {
    // 媒体类型进入查询键，每个筛选维度拥有独立分页，切换 Tab 不会串数据。
    const router = useRouter();
    const [activeMediaType, setActiveMediaType] = useState<ExploreMediaType>("ALL");
    const [selectedItem, setSelectedItem] = useState<ExploreItem | null>(null);
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const feedQuery = useInfiniteQuery<
        ExploreFeed,
        Error,
        InfiniteData<ExploreFeed, string | null>,
        readonly ["index", "explore", "feed", ExploreMediaType],
        string | null
    >({
        queryFn: ({ pageParam }) => listExploreFeed(activeMediaType, pageParam),
        initialPageParam: null,
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? null,
        queryKey: [...EXPLORE_FEED_QUERY_KEY, activeMediaType] as const,
    });
    const items = useMemo(() => {
        const unique = new Map<string, ExploreItem>();
        const matchesTab = (item: ExploreItem) =>
            activeMediaType === "ALL" || item.kind?.toUpperCase() === activeMediaType;

        feedQuery.data?.pages.forEach((page) => {
            page.items?.forEach((item) => {
                if (matchesTab(item) && !unique.has(item.assetId)) {
                    unique.set(item.assetId, item);
                }
            });
        });

        return [...unique.values()];
    }, [activeMediaType, feedQuery.data]);
    const emptyState = feedQuery.data?.pages[0]?.emptyState ?? "暂无生成内容。";
    const errorMessage = feedQuery.isError
        ? consoleErrorMessage(feedQuery.error, "探索内容加载失败，请稍后重试。")
        : null;
    const refreshing = feedQuery.isFetching && !feedQuery.isFetchingNextPage;
    const activeTabId = `explore-media-tab-${activeMediaType}`;

    const openDetail = useCallback((item: ExploreItem, trigger: HTMLButtonElement) => {
        // 记录触发卡片，关闭弹窗后把键盘焦点还回原位置。
        triggerRef.current = trigger;
        setSelectedItem(item);
    }, []);
    const closeDetail = useCallback(() => {
        // 先卸载弹窗再恢复焦点，避免焦点落在已移除的节点上。
        setSelectedItem(null);
        const trigger = triggerRef.current;

        window.requestAnimationFrame(() => trigger?.focus());
    }, []);
    const remixDetail = useCallback(() => {
        const item = selectedItem;
        const mediaMode = item?.kind === "video" ? "video" : item?.kind === "image" ? "image" : null;
        const prompt = item?.prompt?.trim();

        if (!item || !mediaMode || !prompt) {
            return;
        }

        const duration =
            mediaMode === "video" && item.durationMs && item.durationMs > 0
                ? Math.max(1, Math.round(item.durationMs / 1000))
                : undefined;
        const resolution = item.resolution?.trim();
        const ratio = item.aspectRatio?.trim();
        const params: AiChatComposerFeatureParams = {
            background: "auto",
            ...(duration ? { duration: String(duration) } : {}),
            model: item.model?.trim() || undefined,
            modelId: item.modelId?.trim() || undefined,
            quantity: 1,
            ...(ratio && ratio !== "—" ? { ratio } : {}),
            ...(resolution && resolution !== "—" ? { resolution } : {}),
        };
        const prefill: DansComposerPrefill = {
            capsule: {
                id: `asset-remix-${mediaMode}`,
                kind: mediaMode,
                label: AI_CHAT_TOOL_LABELS[mediaMode],
            },
            id: `asset-remix-${item.assetId}`,
            notice: DEFAULT_DANS_PREFILL_NOTICE,
            params,
            prompt,
        };

        saveDansComposerPrefill(prefill);
        setSelectedItem(null);
        triggerRef.current = null;
        router.push(indexPageHref(INDEX_PAGE_KEYS.dans));
    }, [router, selectedItem]);

    return (
        <section aria-labelledby="explore-page-title" className={styles.page}>
            <div className={styles.scroller}>
                <header className={styles.hero}>
                    <div className={styles.heroCopy}>
                        <span className={styles.heroKicker}>EXPLORE · 全站灵感</span>
                        <h1 className={styles.heroTitle} id="explore-page-title">
                            看见此刻，正在发生的想象
                        </h1>
                        <p className={styles.heroSubtitle}>
                            聚合全站创作者公开的图片、视频与音频作品，点开卡片即可查看提示词、生成模型和完整参数。
                        </p>
                    </div>
                </header>

                <div className={styles.headerBar}>
                    <div aria-label="媒体类型" className={styles.mediaTabs} role="tablist">
                        {EXPLORE_MEDIA_TABS.map((tab) => {
                            const active = tab.key === activeMediaType;

                            return (
                                <button
                                    aria-controls="explore-media-panel"
                                    aria-selected={active}
                                    className={`${styles.mediaTab} ${active ? styles.mediaTabActive : ""}`}
                                    id={`explore-media-tab-${tab.key}`}
                                    key={tab.key}
                                    onClick={() => setActiveMediaType(tab.key)}
                                    role="tab"
                                    type="button"
                                >
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>
                    <div className={styles.headerActions}>
                        <button
                            aria-label="刷新探索内容"
                            className={styles.iconButton}
                            disabled={refreshing}
                            onClick={() => void feedQuery.refetch()}
                            title="刷新探索内容"
                            type="button"
                        >
                            {refreshing ? <Loading loading size="16px" /> : <RefreshIcon size={17} />}
                        </button>
                    </div>
                </div>

                <div
                    aria-busy={feedQuery.isPending}
                    aria-labelledby={activeTabId}
                    className={styles.feedPanel}
                    id="explore-media-panel"
                    role="tabpanel"
                >
                    {errorMessage && items.length === 0 ? (
                        <ExploreStatePanel
                            action={
                                <Button
                                    className={styles.retryButton}
                                    onClick={() => void feedQuery.refetch()}
                                    size="small"
                                    variant="outline"
                                >
                                    重试
                                </Button>
                            }
                            copy={errorMessage}
                            icon={<SearchErrorIcon size={22} />}
                            title="探索内容加载失败"
                            tone="alert"
                        />
                    ) : feedQuery.isPending ? (
                        <ExploreSkeletonGrid />
                    ) : items.length === 0 ? (
                        <ExploreStatePanel
                            copy={emptyState}
                            icon={<BrowseGalleryIcon size={22} />}
                            title="暂无探索内容"
                        />
                    ) : (
                        <>
                            {errorMessage ? (
                                <div className={styles.errorNotice} role="alert">
                                    <span className={styles.errorCopy}>{errorMessage}</span>
                                    <Button onClick={() => void feedQuery.refetch()} size="small" variant="outline">
                                        重试
                                    </Button>
                                </div>
                            ) : null}
                            <div aria-live="polite" className={styles.workGrid}>
                                {items.map((item, index) => (
                                    <ExploreCard
                                        item={item}
                                        key={item.assetId}
                                        onOpen={openDetail}
                                        priority={index < 3}
                                    />
                                ))}
                            </div>
                            {feedQuery.hasNextPage ? (
                                <div className={styles.loadMore}>
                                    <Button
                                        loading={feedQuery.isFetchingNextPage}
                                        onClick={() => void feedQuery.fetchNextPage()}
                                        size="small"
                                        variant="outline"
                                    >
                                        加载更多
                                    </Button>
                                </div>
                            ) : (
                                <div className={styles.endState}>已展示全部 {formatCount(items.length)} 件作品</div>
                            )}
                        </>
                    )}
                </div>
            </div>

            {selectedItem ? (
                <ExploreDetailModal item={selectedItem} onClose={closeDetail} onRemix={remixDetail} />
            ) : null}
        </section>
    );
}
