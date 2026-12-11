"use client";

import { useMemo, useState } from "react";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    ChevronLeftIcon,
    DownloadIcon,
    ErrorCircleIcon,
    HeartIcon,
    RefreshIcon,
    ShareIcon,
    StarIcon,
} from "tdesign-icons-react";
import { Loading, Tag } from "tdesign-react";

import { confirmGlobalDialog } from "@/components/ui";
import { localShareWarning, shareCountWarning, shareLink, shareSuccessMessage } from "@/composables/share";
import { useCopyToClipboard } from "@/hooks/ui/use-copy-to-clipboard";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatCount, formatDateTime } from "@/modules/_workspace/_console/composables/_format";
import { useConsoleSession } from "@/modules/_workspace/_console/composables/_session";
import { UserAvatar } from "@/modules/_workspace/_console/modules/identity/users/components/user-avatar";
import {
    DOWNLOAD_URL_STALE_TIME,
    type WorkDetail,
    type WorkRecord,
    followCreator,
    getRelatedWorks,
    getWorkPlay,
    getWorkView,
    isWorkPlayNotReady,
    resolveWorkKind,
    setWorkFavorite,
    setWorkLike,
    shareWork,
    unpublishWork,
} from "@/modules/_workspace/_index/composables/_work";
import { INDEX_PAGE_KEYS, indexExploreWorkHref, indexPageHref } from "@/routes/(_workspace)/(_index)/paths";

import { ExploreKindIcon } from "../../components/explore-kind-icon";
import {
    EXPLORE_FEED_QUERY_KEY,
    type ExploreItem,
    exploreKindLabel,
    exploreStatusLabel,
    exploreStatusTheme,
} from "../../composables/_explore";
import { useWorkRemix } from "../../composables/_remix";
import {
    collectCachedExploreItems,
    findCachedExploreItem,
    findExploreItemByWorkId,
    useExploreOverlayBodyLock,
} from "./composables/_explore-player";
import styles from "./styles/explore-player-view.module.css";

const RELATED_IMAGE_SIZES = "64px";
const STAGE_IMAGE_SIZES = "(max-width: 1023px) 100vw, 70vw";

type ExplorePlayerViewProps = {
    name: string;
};

type InteractionState = {
    active: boolean;
    count: number;
    name: string;
};

type CountState = {
    count: number;
    name: string;
};

function backToExplore(router: ReturnType<typeof useRouter>) {
    // 有浏览历史时返回上一页，直达链接则回探索首页。
    if (window.history.length > 1) {
        router.back();
        return;
    }

    router.push(indexPageHref(INDEX_PAGE_KEYS.explore));
}

// 播放页以作品名重新校验详情，互动计数优先复用列表缓存以减少请求。
export function ExplorePlayerView({ name }: ExplorePlayerViewProps) {
    // 互动状态按作品名隔离，切换作品后自动回落到服务端数据。
    const router = useRouter();
    const queryClient = useQueryClient();
    const prompt = useMessagePrompt();
    const { copy } = useCopyToClipboard();
    const sessionQuery = useConsoleSession();
    const remix = useWorkRemix();
    const [likeState, setLikeState] = useState<InteractionState>();
    const [favoriteState, setFavoriteState] = useState<InteractionState>();
    const [shareState, setShareState] = useState<CountState>();
    const [followState, setFollowState] = useState<{ name: string; following: boolean }>();

    useExploreOverlayBodyLock();

    const viewQuery = useQuery({
        queryFn: () => getWorkView(name),
        queryKey: ["index", "explore", "work-view", name],
        refetchOnWindowFocus: false,
        staleTime: Infinity,
    });
    const detail = viewQuery.data;
    const work = detail?.work;
    const cachedItem = work?.id ? findCachedExploreItem(queryClient, work.id) : undefined;
    const feedItemQuery = useQuery({
        enabled: Boolean(work?.id) && !cachedItem,
        queryFn: () => findExploreItemByWorkId(work?.id ?? name),
        queryKey: ["index", "explore", "work-feed-item", work?.id ?? name],
        staleTime: Infinity,
    });
    const feedItem = cachedItem ?? feedItemQuery.data ?? undefined;
    const playQuery = useQuery({
        enabled: viewQuery.isSuccess,
        queryFn: () => getWorkPlay(name),
        queryKey: ["index", "explore", "work-play", name],
        retry: false,
        staleTime: DOWNLOAD_URL_STALE_TIME,
    });
    const relatedQuery = useQuery({
        enabled: viewQuery.isSuccess,
        queryFn: () => getRelatedWorks(name),
        queryKey: ["index", "explore", "work-related", name],
    });
    const relatedFeedMap = useMemo(() => {
        const map = new Map<string, ExploreItem>();
        const relatedIds = new Set((relatedQuery.data?.items ?? []).map((item) => item.id).filter(Boolean));

        collectCachedExploreItems(queryClient).forEach((item) => {
            if (item.workId && relatedIds.has(item.workId)) {
                map.set(item.workId, item);
            }
        });

        return map;
    }, [queryClient, relatedQuery.data]);
    const likeMutation = useMutation({
        mutationFn: (active: boolean) => setWorkLike(name, active),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error, "点赞失败，请稍后重试。") }),
        onSuccess: (result) => setLikeState({ active: result.active, count: result.count, name }),
    });
    const favoriteMutation = useMutation({
        mutationFn: (active: boolean) => setWorkFavorite(name, active),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error, "收藏失败，请稍后重试。") }),
        onSuccess: (result) => setFavoriteState({ active: result.active, count: result.count, name }),
    });
    const shareMutation = useMutation({
        mutationFn: () => shareWork(name),
    });
    const followMutation = useMutation({
        mutationFn: (creatorId: string) => followCreator(creatorId),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error, "关注失败，请稍后重试。") }),
        onSuccess: () => {
            setFollowState({ following: true, name });
            prompt.success("已关注创作者。");
        },
    });
    const unpublishMutation = useMutation({
        mutationFn: () => unpublishWork(name),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error, "下架失败，请稍后重试。") }),
        onSuccess: (updatedWork) => {
            queryClient.setQueryData<WorkDetail>(["index", "explore", "work-view", name], (current) =>
                current ? { ...current, work: updatedWork } : current,
            );
            prompt.success("作品已下架。");
            void queryClient.invalidateQueries({ queryKey: EXPLORE_FEED_QUERY_KEY });
        },
    });

    const liked = likeState?.name === name ? likeState.active : (detail?.liked ?? false);
    const likeCount = likeState?.name === name ? likeState.count : (detail?.likeCount ?? 0);
    const favorited = favoriteState?.name === name ? favoriteState.active : (detail?.favorited ?? false);
    const favoriteCount = favoriteState?.name === name ? favoriteState.count : (detail?.favoriteCount ?? 0);
    const shareCount = shareState?.name === name ? shareState.count : (detail?.shareCount ?? 0);
    const remixCount = detail?.remixCount ?? 0;
    const following = followState?.name === name ? followState.following : (detail?.creatorFollowed ?? false);
    const ownWork = Boolean(sessionQuery.data?.username && work?.ownerId === sessionQuery.data.username);
    const kind = work ? resolveWorkKind(work, feedItem?.kind ?? undefined, playQuery.data?.downloadUrl) : undefined;
    const title = work?.title?.trim() || "未命名作品";
    const authorName = ownWork
        ? sessionQuery.data?.username?.trim() || sessionQuery.data?.displayName?.trim() || "创作者信息不可用"
        : feedItem?.authorName?.trim() || "创作者信息不可用";
    const description = work?.description?.trim() || "暂无作品简介。";
    const downloadUrl = playQuery.data?.downloadUrl;

    const handleShare = async () => {
        const { outcome, url } = await shareLink({
            copy,
            path: indexExploreWorkHref(name),
            title,
        });

        if (outcome === "cancelled") {
            return;
        }
        if (outcome === "local-only") {
            prompt.warning(localShareWarning(url));
            return;
        }
        if (outcome === "failed") {
            prompt.error("复制分享链接失败，请手动复制浏览器地址。");
            return;
        }

        try {
            const result = await shareMutation.mutateAsync();

            setShareState({ count: result.shareCount, name });
            prompt.success(shareSuccessMessage(outcome, "member"));
        } catch (error) {
            prompt.warning(shareCountWarning(outcome, consoleErrorMessage(error)));
        }
    };

    const handleRemix = () => {
        // 做同款只把参数回显到创作页输入框，不再创建草稿作品。
        if (!feedItem) {
            prompt.warning("该作品暂无可复用的生成参数。");
            return;
        }

        remix(feedItem);
    };
    const requestUnpublish = () => {
        confirmGlobalDialog({
            title: "下架作品",
            content: "下架后作品会从探索页移除，生成结果和作品记录仍会保留，可再次发布。",
            confirmText: "下架",
            danger: true,
            onConfirm: () => unpublishMutation.mutate(),
        });
    };

    if (viewQuery.isPending) {
        return (
            <section aria-labelledby="explore-player-title" className={styles.page}>
                <h1 className="sr-only" id="explore-player-title">
                    探索作品播放页
                </h1>
                <div className={styles.topBar}>
                    <button
                        aria-label="返回探索页"
                        className={styles.backButton}
                        onClick={() => backToExplore(router)}
                        type="button"
                    >
                        <ChevronLeftIcon size={20} />
                    </button>
                    <span className={styles.topBarName}>探索作品</span>
                </div>
                <div className={styles.stateArea} role="status">
                    <Loading loading size="24px" />
                    <span>正在加载作品…</span>
                </div>
            </section>
        );
    }

    if (viewQuery.isError || !work) {
        return (
            <section aria-labelledby="explore-player-title" className={styles.page}>
                <h1 className="sr-only" id="explore-player-title">
                    探索作品播放页
                </h1>
                <div className={styles.topBar}>
                    <button
                        aria-label="返回探索页"
                        className={styles.backButton}
                        onClick={() => backToExplore(router)}
                        type="button"
                    >
                        <ChevronLeftIcon size={20} />
                    </button>
                    <span className={styles.topBarName}>探索作品</span>
                </div>
                <div className={styles.stateArea} role="alert">
                    <span aria-hidden className={styles.stateIcon}>
                        <ErrorCircleIcon size={26} />
                    </span>
                    <strong className={styles.stateTitle}>作品加载失败</strong>
                    <span>{viewQuery.error ? consoleErrorMessage(viewQuery.error) : "作品不存在或暂不可见。"}</span>
                    <button className={styles.stateButton} onClick={() => void viewQuery.refetch()} type="button">
                        <RefreshIcon size={16} />
                        重试
                    </button>
                </div>
            </section>
        );
    }

    return (
        <section aria-labelledby="explore-player-title" className={styles.page}>
            <header className={styles.topBar}>
                <button
                    aria-label="返回探索页"
                    className={styles.backButton}
                    onClick={() => backToExplore(router)}
                    type="button"
                >
                    <ChevronLeftIcon size={20} />
                </button>
                <span className={styles.topBarTitle}>
                    <span className={styles.topBarKicker}>探索</span>
                    <span className={styles.topBarName}>{title}</span>
                </span>
                <div className={styles.topBarActions}>
                    {ownWork && work.status === "published" ? (
                        <button
                            aria-label="下架作品"
                            className={styles.followButton}
                            disabled={unpublishMutation.isPending}
                            onClick={requestUnpublish}
                            type="button"
                        >
                            {unpublishMutation.isPending ? "下架中…" : "下架"}
                        </button>
                    ) : null}
                    {downloadUrl ? (
                        <a
                            aria-label="下载作品文件"
                            className={styles.downloadLink}
                            download={title}
                            href={downloadUrl}
                        >
                            <DownloadIcon size={17} />
                            <span className={styles.downloadText}>下载</span>
                        </a>
                    ) : null}
                </div>
            </header>

            <div className={styles.body}>
                <div className={styles.stageColumn}>
                    <div aria-label="作品播放区域" className={styles.stage} data-kind={kind ?? "unknown"} role="region">
                        {playQuery.isPending ? (
                            <div className={styles.mediaState} role="status">
                                <Loading loading size="22px" />
                                <span>正在加载播放文件…</span>
                            </div>
                        ) : playQuery.isError ? (
                            <div className={styles.mediaState} role="alert">
                                <span aria-hidden className={styles.mediaIcon}>
                                    <ErrorCircleIcon size={28} />
                                </span>
                                <strong className={styles.stateTitle}>暂时无法播放</strong>
                                <span>
                                    {isWorkPlayNotReady(playQuery.error)
                                        ? "作品暂无可播放的文件。"
                                        : consoleErrorMessage(playQuery.error, "播放文件加载失败，请稍后重试。")}
                                </span>
                                <button
                                    className={styles.stateButton}
                                    onClick={() => void playQuery.refetch()}
                                    type="button"
                                >
                                    <RefreshIcon size={16} />
                                    重试
                                </button>
                            </div>
                        ) : downloadUrl ? (
                            kind === "video" ? (
                                <video
                                    aria-label={`${title} 视频播放器`}
                                    className={styles.mediaVideo}
                                    controls
                                    playsInline
                                    poster={feedItem?.thumbnailUrl?.trim() || undefined}
                                    preload="metadata"
                                    src={downloadUrl}
                                />
                            ) : kind === "image" ? (
                                <Image
                                    alt={title}
                                    className={styles.mediaImage}
                                    fill
                                    sizes={STAGE_IMAGE_SIZES}
                                    src={downloadUrl}
                                    unoptimized
                                />
                            ) : kind === "audio" ? (
                                <div className={styles.audioStage}>
                                    <span aria-hidden className={styles.audioIcon}>
                                        <ExploreKindIcon kind="audio" size={40} />
                                    </span>
                                    <div className={styles.audioCopy}>
                                        <strong>{title}</strong>
                                        <span>{authorName}</span>
                                    </div>
                                    <audio
                                        aria-label={`${title} 音频播放器`}
                                        className={styles.audioPlayer}
                                        controls
                                        preload="metadata"
                                        src={downloadUrl}
                                    />
                                </div>
                            ) : (
                                <div className={styles.mediaState}>
                                    <span aria-hidden className={styles.mediaIcon}>
                                        <ExploreKindIcon kind={kind} size={30} />
                                    </span>
                                    <strong className={styles.stateTitle}>暂不支持在线预览</strong>
                                    <span>该作品类型无法在浏览器中直接播放，可下载文件后查看。</span>
                                    <a className={styles.stateButton} download={title} href={downloadUrl}>
                                        <DownloadIcon size={16} />
                                        下载文件
                                    </a>
                                </div>
                            )
                        ) : null}
                    </div>

                    <div aria-label="作品互动" className={styles.actionBar} role="group">
                        <button
                            aria-label={liked ? "取消点赞" : "点赞"}
                            aria-pressed={liked}
                            className={`${styles.actionButton} ${liked ? styles.actionButtonActive : ""}`}
                            disabled={likeMutation.isPending}
                            onClick={() => likeMutation.mutate(!liked)}
                            type="button"
                        >
                            <HeartIcon size={18} />
                            <span>点赞</span>
                            <span className={styles.actionCount}>{formatCount(likeCount)}</span>
                        </button>
                        <button
                            aria-label={favorited ? "取消收藏" : "收藏"}
                            aria-pressed={favorited}
                            className={`${styles.actionButton} ${favorited ? styles.actionButtonActive : ""}`}
                            disabled={favoriteMutation.isPending}
                            onClick={() => favoriteMutation.mutate(!favorited)}
                            type="button"
                        >
                            <StarIcon size={18} />
                            <span>收藏</span>
                            <span className={styles.actionCount}>{formatCount(favoriteCount)}</span>
                        </button>
                        <button
                            aria-label="分享作品"
                            className={styles.actionButton}
                            disabled={shareMutation.isPending}
                            onClick={() => void handleShare()}
                            type="button"
                        >
                            <ShareIcon size={18} />
                            <span>分享</span>
                            <span className={styles.actionCount}>{formatCount(shareCount)}</span>
                        </button>
                        <button
                            aria-label="做同款"
                            className={styles.actionButton}
                            disabled={!feedItem}
                            onClick={handleRemix}
                            title={feedItem ? undefined : "该作品暂无可复用的生成参数。"}
                            type="button"
                        >
                            <RefreshIcon size={18} />
                            <span>做同款</span>
                            <span className={styles.actionCount}>{formatCount(remixCount)}</span>
                        </button>
                    </div>
                </div>

                <aside aria-label="作品信息" className={styles.infoPanel}>
                    <div className={styles.infoHeader}>
                        <div className={styles.badgeRow}>
                            {kind ? (
                                <Tag size="small" theme="default" variant="light">
                                    <span className={styles.kindTag}>
                                        <ExploreKindIcon kind={kind} size={13} />
                                        {exploreKindLabel(kind)}
                                    </span>
                                </Tag>
                            ) : null}
                            <Tag size="small" theme={exploreStatusTheme(work.status)} variant="light">
                                {exploreStatusLabel(work.status)}
                            </Tag>
                        </div>
                        <h1 className={styles.title} id="explore-player-title">
                            {title}
                        </h1>
                    </div>

                    <div className={styles.authorRow}>
                        <UserAvatar name={authorName} size={40} />
                        <span className={styles.authorCopy}>
                            <span className={styles.authorName}>{authorName}</span>
                            <span className={styles.authorMeta}>创作者</span>
                        </span>
                        {ownWork ? (
                            <span className={styles.ownBadge}>我的作品</span>
                        ) : work.ownerId ? (
                            following ? (
                                <span className={styles.followingBadge}>已关注</span>
                            ) : (
                                <button
                                    className={styles.followButton}
                                    disabled={followMutation.isPending}
                                    onClick={() => followMutation.mutate(work.ownerId ?? "")}
                                    type="button"
                                >
                                    关注
                                </button>
                            )
                        ) : null}
                    </div>

                    <p className={styles.description}>{description}</p>

                    <dl className={styles.stats}>
                        <div className={styles.statItem}>
                            <dt>浏览</dt>
                            <dd>{formatCount(detail?.viewCount ?? work.viewCount ?? 0)}</dd>
                        </div>
                        <div className={styles.statItem}>
                            <dt>点赞</dt>
                            <dd>{formatCount(likeCount)}</dd>
                        </div>
                        <div className={styles.statItem}>
                            <dt>收藏</dt>
                            <dd>{formatCount(favoriteCount)}</dd>
                        </div>
                        <div className={styles.statItem}>
                            <dt>分享</dt>
                            <dd>{formatCount(shareCount)}</dd>
                        </div>
                        <div className={styles.statItem}>
                            <dt>二创</dt>
                            <dd>{formatCount(remixCount)}</dd>
                        </div>
                    </dl>

                    <dl className={styles.metaList}>
                        <div>
                            <dt>发布时间</dt>
                            <dd>{formatDateTime(work.publishedAt ?? work.createdAt)}</dd>
                        </div>
                        <div>
                            <dt>作品编号</dt>
                            <dd className={styles.mono}>{work.id ?? "—"}</dd>
                        </div>
                    </dl>

                    <section aria-label="相关作品" className={styles.relatedSection}>
                        <div className={styles.relatedHeader}>
                            <strong>相关作品</strong>
                            <span>{relatedQuery.data?.items?.length ?? 0} 个</span>
                        </div>
                        {relatedQuery.isPending ? (
                            <div className={styles.relatedState} role="status">
                                <Loading loading size="16px" />
                                正在加载相关作品…
                            </div>
                        ) : relatedQuery.isError ? (
                            <div className={styles.relatedState} role="alert">
                                <span>{consoleErrorMessage(relatedQuery.error, "相关作品加载失败。")}</span>
                                <button
                                    className={styles.relatedRetry}
                                    onClick={() => void relatedQuery.refetch()}
                                    type="button"
                                >
                                    重试
                                </button>
                            </div>
                        ) : (relatedQuery.data?.items?.length ?? 0) === 0 ? (
                            <div className={styles.relatedState}>
                                {relatedQuery.data?.emptyState || "暂无相关作品。"}
                            </div>
                        ) : (
                            <div className={styles.relatedList}>
                                {(relatedQuery.data?.items ?? []).map((item) =>
                                    item.id ? (
                                        <RelatedWork feedItem={relatedFeedMap.get(item.id)} key={item.id} work={item} />
                                    ) : null,
                                )}
                            </div>
                        )}
                    </section>
                </aside>
            </div>
        </section>
    );
}

function RelatedWork({ feedItem, work }: { feedItem?: ExploreItem; work: WorkRecord }) {
    // 缩略图优先复用信息流缓存，缺失时展示类型图标。
    const title = work.title?.trim() || "未命名作品";
    const thumbnailUrl =
        feedItem?.thumbnailUrl?.trim() || (feedItem?.kind === "image" ? feedItem.playbackUrl?.trim() : undefined);
    const kind = resolveWorkKind(work, feedItem?.kind ?? undefined);

    return (
        <Link
            aria-label={`打开相关作品 ${title}`}
            className={styles.relatedItem}
            href={indexExploreWorkHref(work.id ?? "")}
        >
            <span className={styles.relatedThumb}>
                {thumbnailUrl ? (
                    <Image
                        alt=""
                        className={styles.relatedImage}
                        fill
                        sizes={RELATED_IMAGE_SIZES}
                        src={thumbnailUrl}
                        unoptimized
                    />
                ) : (
                    <ExploreKindIcon kind={kind} size={18} />
                )}
            </span>
            <span className={styles.relatedCopy}>
                <span className={styles.relatedTitle}>{title}</span>
                <span className={styles.relatedMeta}>{kind ? exploreKindLabel(kind) : "素材"}</span>
            </span>
        </Link>
    );
}
