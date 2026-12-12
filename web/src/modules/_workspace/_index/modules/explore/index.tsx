"use client";

import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";

import { type InfiniteData, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { BrowseGalleryIcon, RefreshIcon, SearchErrorIcon } from "tdesign-icons-react";
import { Button, Loading } from "tdesign-react";

import { confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { useEffectiveUserRole } from "@/hooks/utils/use-effective-user-role";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatCount } from "@/modules/_workspace/_console/composables/_format";
import { useConsoleSession } from "@/modules/_workspace/_console/composables/_session";
import { setWorkFavorite, setWorkLike, takedownWork } from "@/modules/_workspace/_index/composables/_work";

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
import { useWorkRemix } from "./composables/_remix";
import styles from "./styles/explore-view.module.css";

const SKELETON_CARDS = 6;

type WorkInteractionState = {
    active: boolean;
    count: number;
};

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
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const sessionQuery = useConsoleSession();
    const remix = useWorkRemix();
    const { ready, userRole } = useEffectiveUserRole();
    const isAdmin = ready && userRole === "admin";
    const [likeStates, setLikeStates] = useState<Record<string, WorkInteractionState>>({});
    const [favoriteStates, setFavoriteStates] = useState<Record<string, WorkInteractionState>>({});
    const likeMutation = useMutation({
        mutationFn: (input: { active: boolean; workId: string }) => setWorkLike(input.workId, input.active),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error, "点赞失败，请稍后重试。") }),
        onSuccess: (result, variables) => {
            setLikeStates((current) => ({
                ...current,
                [variables.workId]: { active: result.active, count: result.count },
            }));
        },
    });
    const favoriteMutation = useMutation({
        mutationFn: (input: { active: boolean; workId: string }) => setWorkFavorite(input.workId, input.active),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error, "收藏失败，请稍后重试。") }),
        onSuccess: (result, variables) => {
            setFavoriteStates((current) => ({
                ...current,
                [variables.workId]: { active: result.active, count: result.count },
            }));
        },
    });
    const takedownMutation = useMutation({
        mutationFn: (workId: string) => takedownWork(workId),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error, "下架失败，请稍后重试。") }),
        onSuccess: () => {
            prompt.success("作品已下架。");
            closeDetail();
            void queryClient.invalidateQueries({ queryKey: EXPLORE_FEED_QUERY_KEY });
        },
    });
    const selectedWorkId = selectedItem?.workId ?? undefined;
    const requestTakedown = () => {
        if (!selectedWorkId) {
            return;
        }

        confirmGlobalDialog({
            title: "下架/违规处理",
            content: "下架后作品会从探索页移除，作品记录与生成结果仍会保留。",
            confirmText: "下架",
            danger: true,
            onConfirm: () => takedownMutation.mutate(selectedWorkId),
        });
    };
    const selectedLike = selectedWorkId ? likeStates[selectedWorkId] : undefined;
    const selectedLiked = selectedLike?.active ?? selectedItem?.liked ?? false;
    const selectedLikeCount = selectedLike?.count ?? selectedItem?.likeCount ?? 0;
    const currentUsername = sessionQuery.data?.username;
    const selectedOwner = Boolean(selectedItem?.ownerId && selectedItem.ownerId === currentUsername);
    const selectedCanInteract = Boolean(selectedWorkId && currentUsername && !selectedOwner);
    const selectedLiking = Boolean(
        selectedWorkId && likeMutation.isPending && likeMutation.variables?.workId === selectedWorkId,
    );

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
                                {items.map((item, index) => {
                                    const likeState = item.workId ? likeStates[item.workId] : undefined;
                                    const favoriteState = item.workId ? favoriteStates[item.workId] : undefined;
                                    const owner = Boolean(item.ownerId && item.ownerId === currentUsername);
                                    const canInteract = Boolean(item.workId && currentUsername && !owner);
                                    const liked = likeState?.active ?? item.liked ?? false;
                                    const favorited = favoriteState?.active ?? item.favorited ?? false;
                                    const likeCount = likeState?.count ?? item.likeCount;
                                    const favoriteCount = favoriteState?.count ?? item.favoriteCount;
                                    const liking = Boolean(
                                        item.workId &&
                                        likeMutation.isPending &&
                                        likeMutation.variables?.workId === item.workId,
                                    );
                                    const favoriting = Boolean(
                                        item.workId &&
                                        favoriteMutation.isPending &&
                                        favoriteMutation.variables?.workId === item.workId,
                                    );

                                    return (
                                        <ExploreCard
                                            favoriteCount={favoriteCount}
                                            favorited={favorited}
                                            favoriting={favoriting}
                                            item={{ ...item, likeCount }}
                                            key={item.assetId}
                                            liked={liked}
                                            liking={liking}
                                            onFavorite={
                                                canInteract && item.workId
                                                    ? () =>
                                                          favoriteMutation.mutate({
                                                              active: !favorited,
                                                              workId: item.workId as string,
                                                          })
                                                    : undefined
                                            }
                                            onLike={
                                                canInteract && item.workId
                                                    ? () =>
                                                          likeMutation.mutate({
                                                              active: !liked,
                                                              workId: item.workId as string,
                                                          })
                                                    : undefined
                                            }
                                            onOpen={openDetail}
                                            priority={index < 3}
                                        />
                                    );
                                })}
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
                <ExploreDetailModal
                    context="explore"
                    isAdmin={isAdmin}
                    isOwner={selectedOwner}
                    item={selectedItem}
                    liked={selectedLiked}
                    likeCount={selectedLikeCount}
                    liking={selectedLiking}
                    onClose={closeDetail}
                    onLike={
                        selectedCanInteract && selectedWorkId
                            ? () => likeMutation.mutate({ active: !selectedLiked, workId: selectedWorkId })
                            : undefined
                    }
                    onRemix={() => remix(selectedItem)}
                    onTakedown={isAdmin && selectedWorkId ? requestTakedown : undefined}
                />
            ) : null}
        </section>
    );
}
