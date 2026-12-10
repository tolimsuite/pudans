"use client";

import { useState } from "react";

import Image from "next/image";

import {
    BrowseIcon,
    CloseCircleIcon,
    ErrorCircleIcon,
    FolderIcon,
    HeartFilledIcon,
    HeartIcon,
    PlayCircleIcon,
    QueueIcon,
    RefreshIcon,
    ShareIcon,
    StarFilledIcon,
    StarIcon,
} from "tdesign-icons-react";
import { Button, Loading, Progress, Tag } from "tdesign-react";

import { formatCount, formatCountOrDash } from "@/modules/_workspace/_console/composables/_format";

import {
    type ExploreItem,
    exploreItemCoverUrl,
    exploreItemTitle,
    exploreKindLabel,
    formatExploreMediaDuration,
} from "../composables/_explore";
import styles from "../styles/explore-view.module.css";
import { ExploreKindIcon } from "./explore-kind-icon";
import { ExploreWaveform } from "./explore-waveform";

export type ExploreCardStatus = "cancelled" | "completed" | "failed" | "generating" | "queued";

type ExploreCardProps = {
    coverAspectRatio?: string;
    errorMessage?: string;
    favoriteCount?: number | null;
    favorited?: boolean;
    item: ExploreItem;
    liked?: boolean;
    onFavorite?: () => void;
    onGoAssets?: () => void;
    onLike?: () => void;
    onOpen?: (item: ExploreItem, trigger: HTMLButtonElement) => void;
    onRetry?: () => void;
    onShare?: () => void;
    onUnpublish?: () => void;
    priority?: boolean;
    progress?: number;
    queuePosition?: number;
    retrying?: boolean;
    sharing?: boolean;
    status?: ExploreCardStatus;
    unpublishing?: boolean;
};

const STATUS_THEMES: Record<ExploreCardStatus, "danger" | "default" | "primary" | "success" | "warning"> = {
    cancelled: "default",
    completed: "success",
    failed: "danger",
    generating: "primary",
    queued: "warning",
};

const STATUS_CLASSES: Record<ExploreCardStatus, string> = {
    cancelled: styles.statusBadgeCancelled,
    completed: styles.statusBadgeCompleted,
    failed: styles.statusBadgeFailed,
    generating: styles.statusBadgeGenerating,
    queued: styles.statusBadgeQueued,
};

const COVER_CLASSES: Record<ExploreCardStatus, string> = {
    cancelled: styles.coverCancelled,
    completed: "",
    failed: styles.coverFailed,
    generating: styles.coverGenerating,
    queued: styles.coverQueued,
};

const VIDEO_COVER_SEEK_SECONDS = 0.1;

export function ExploreCard({
    coverAspectRatio,
    errorMessage,
    favoriteCount,
    favorited = false,
    item,
    liked = false,
    onFavorite,
    onGoAssets,
    onLike,
    onOpen,
    onRetry,
    onShare,
    onUnpublish,
    priority = false,
    progress,
    queuePosition,
    retrying = false,
    sharing = false,
    status,
    unpublishing = false,
}: ExploreCardProps) {
    // 卡片以独立按钮承载详情入口，重试操作保持为按钮避免嵌套
    const title = exploreItemTitle(item);
    const coverUrl = exploreItemCoverUrl(item);
    const videoPreviewUrl = !coverUrl && item.kind === "video" ? item.playbackUrl?.trim() || undefined : undefined;
    const [videoReady, setVideoReady] = useState(false);
    const duration = formatExploreMediaDuration(item.durationMs);
    const authorName = item.authorName?.trim() || "创作者信息不可用";
    const kindLabel = exploreKindLabel(item.kind);
    const likeCount = item.likeCount;
    const hasStats = likeCount != null || favoriteCount != null || item.viewCount != null;
    const stats = hasStats
        ? [
              likeCount != null ? `${formatCount(likeCount)} 次点赞` : null,
              favoriteCount != null ? `${formatCount(favoriteCount)} 次收藏` : null,
              item.viewCount != null ? `${formatCount(item.viewCount)} 次浏览` : null,
          ]
              .filter(Boolean)
              .join("，")
        : "";
    const modelLabel = item.model?.trim() || item.modelId?.trim() || null;
    const resolvedStatus = status;
    const statusText =
        resolvedStatus === "completed"
            ? "✓ 生成完成"
            : resolvedStatus === "generating"
              ? "生成中"
              : resolvedStatus === "queued"
                ? "排队中"
                : resolvedStatus === "failed"
                  ? "生成失败"
                  : resolvedStatus === "cancelled"
                    ? "已取消"
                    : null;
    const showWaveform = item.kind === "audio" && (!resolvedStatus || resolvedStatus === "completed");

    return (
        <article
            className={`${styles.workCard} ${onOpen ? styles.workCardInteractive : ""}`}
            data-status={resolvedStatus ?? "published"}
            data-testid="creation-work-card"
        >
            {onOpen ? (
                <button
                    aria-haspopup="dialog"
                    aria-label={`查看${kindLabel}作品 ${title}${stats ? `，${stats}` : ""}`}
                    className={styles.workCardLink}
                    onClick={(event) => onOpen(item, event.currentTarget)}
                    type="button"
                />
            ) : null}
            <div
                className={`${styles.cover} ${resolvedStatus ? COVER_CLASSES[resolvedStatus] : ""}`}
                style={{ aspectRatio: coverAspectRatio }}
            >
                {videoPreviewUrl ? (
                    <>
                        <video
                            aria-hidden
                            className={`${styles.coverVideo} ${videoReady ? "" : styles.coverVideoLoading}`}
                            muted
                            onLoadedData={() => setVideoReady(true)}
                            onLoadedMetadata={(event) => {
                                const element = event.currentTarget;
                                const duration = Number.isFinite(element.duration) ? element.duration : 0;

                                element.currentTime = Math.min(VIDEO_COVER_SEEK_SECONDS, duration);
                            }}
                            playsInline
                            preload="auto"
                            src={`${videoPreviewUrl}#t=${VIDEO_COVER_SEEK_SECONDS}`}
                        />
                        {videoReady ? null : (
                            <span aria-hidden className={styles.coverFallback}>
                                <ExploreKindIcon kind="video" size={34} />
                            </span>
                        )}
                    </>
                ) : coverUrl ? (
                    <Image
                        alt={title}
                        className={styles.coverImage}
                        fill
                        priority={priority}
                        sizes="(max-width: 639px) 92vw, (max-width: 1023px) 46vw, 31vw"
                        src={coverUrl}
                        unoptimized
                    />
                ) : (
                    <span aria-hidden className={styles.coverFallback}>
                        <ExploreKindIcon kind={item.kind} size={34} />
                    </span>
                )}
                <span aria-hidden className={styles.coverShade} />
                <span className={styles.kindBadge}>
                    <ExploreKindIcon kind={item.kind} size={12} />
                    {kindLabel}
                </span>
                {resolvedStatus && statusText ? (
                    <Tag
                        className={`${styles.statusBadge} ${STATUS_CLASSES[resolvedStatus]}`}
                        size="small"
                        theme={STATUS_THEMES[resolvedStatus]}
                        variant="dark"
                    >
                        {statusText}
                    </Tag>
                ) : null}
                {duration ? (
                    <span className={`${styles.durationBadge} ${resolvedStatus ? styles.durationBadgeStacked : ""}`}>
                        {duration}
                    </span>
                ) : null}
                {item.kind === "video" && resolvedStatus === "completed" ? (
                    <span aria-hidden className={styles.playBadge}>
                        <PlayCircleIcon size={32} />
                    </span>
                ) : null}
                {showWaveform ? (
                    <span aria-hidden className={styles.cardWaveform}>
                        <ExploreWaveform barCount={44} seed={item.waveformSeed} />
                    </span>
                ) : null}
                {modelLabel ? (
                    <span className={styles.modelBadge} title={modelLabel}>
                        {modelLabel}
                    </span>
                ) : null}
                {resolvedStatus === "completed" && (onGoAssets || onShare || onUnpublish) ? (
                    <span className={styles.cardOverlayActions}>
                        {onGoAssets ? (
                            <Button
                                className={styles.cardOverlayAction}
                                icon={<FolderIcon size={14} />}
                                onClick={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    onGoAssets();
                                }}
                                size="small"
                                type="button"
                                variant="text"
                            >
                                去资产
                            </Button>
                        ) : null}
                        {onShare ? (
                            <Button
                                className={styles.cardOverlayAction}
                                icon={<ShareIcon size={14} />}
                                loading={sharing}
                                onClick={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    onShare();
                                }}
                                size="small"
                                type="button"
                                variant="text"
                            >
                                分享
                            </Button>
                        ) : null}
                        {onUnpublish ? (
                            <Button
                                className={styles.cardOverlayAction}
                                icon={<CloseCircleIcon size={14} />}
                                loading={unpublishing}
                                onClick={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    onUnpublish();
                                }}
                                size="small"
                                type="button"
                                variant="text"
                            >
                                下架
                            </Button>
                        ) : null}
                    </span>
                ) : null}
                {resolvedStatus === "generating" ? <span aria-hidden className={styles.coverShimmer} /> : null}
                {resolvedStatus === "generating" ? (
                    <span aria-label="任务生成中" className={styles.coverState} role="status">
                        <Loading loading size="28px" />
                    </span>
                ) : resolvedStatus === "queued" ? (
                    <span className={`${styles.coverState} ${styles.coverStateQueued}`}>
                        <QueueIcon size={24} />
                        <span>{queuePosition != null ? `排队第 ${queuePosition} 位` : "排队中"}</span>
                    </span>
                ) : resolvedStatus === "failed" ? (
                    <span className={`${styles.coverState} ${styles.coverStateFailed}`}>
                        <ErrorCircleIcon size={24} />
                        <span className={styles.coverStateTitle}>生成失败</span>
                        {errorMessage ? (
                            <span className={styles.coverStateError} title={errorMessage}>
                                {errorMessage}
                            </span>
                        ) : null}
                    </span>
                ) : resolvedStatus === "cancelled" ? (
                    <span className={`${styles.coverState} ${styles.coverStateCancelled}`}>
                        <CloseCircleIcon size={24} />
                        <span>任务已取消</span>
                    </span>
                ) : null}
            </div>
            <div className={styles.cardBody}>
                <div className={styles.cardHeading}>
                    <span className={styles.cardTitle} title={title}>
                        {title}
                    </span>
                </div>
                {resolvedStatus === "generating" && progress != null ? (
                    <span className={styles.cardProgress}>
                        <Progress label={false} percentage={progress} size="small" strokeWidth={4} theme="line" />
                    </span>
                ) : null}
                {item.prompt ? <span className={styles.cardPrompt}>{item.prompt}</span> : null}
                <span className={styles.cardFooter}>
                    <span className={styles.cardAuthor}>
                        {item.authorAvatar ? (
                            <Image
                                alt=""
                                aria-hidden
                                className={styles.cardAvatar}
                                height={24}
                                src={item.authorAvatar}
                                unoptimized
                                width={24}
                            />
                        ) : (
                            <span aria-hidden className={styles.cardAvatarFallback}>
                                {authorName.slice(0, 1)}
                            </span>
                        )}
                        <span className={styles.cardAuthorName}>{authorName}</span>
                    </span>
                    {hasStats ? (
                        <span className={styles.cardStats}>
                            {onLike ? (
                                <Button
                                    aria-label={liked ? "取消点赞" : "点赞"}
                                    className={`${styles.cardInteraction} ${liked ? styles.cardInteractionLiked : ""}`}
                                    icon={liked ? <HeartFilledIcon size={14} /> : <HeartIcon size={14} />}
                                    onClick={onLike}
                                    size="small"
                                    variant="text"
                                >
                                    {formatCountOrDash(likeCount)}
                                </Button>
                            ) : (
                                <span title={`${formatCountOrDash(likeCount)} 次点赞`}>
                                    <HeartIcon size={13} />
                                    {formatCountOrDash(likeCount)}
                                </span>
                            )}
                            {onFavorite ? (
                                <Button
                                    aria-label={favorited ? "取消收藏" : "收藏"}
                                    className={`${styles.cardInteraction} ${styles.cardInteractionFavorite} ${
                                        favorited ? styles.cardInteractionFavorited : ""
                                    }`}
                                    icon={favorited ? <StarFilledIcon size={14} /> : <StarIcon size={14} />}
                                    onClick={onFavorite}
                                    size="small"
                                    variant="text"
                                >
                                    {formatCountOrDash(favoriteCount)}
                                </Button>
                            ) : null}
                            <span title={`${formatCountOrDash(item.viewCount)} 次浏览`}>
                                <BrowseIcon size={14} />
                                {formatCountOrDash(item.viewCount)}
                            </span>
                        </span>
                    ) : null}
                </span>
                {onRetry ? (
                    <span className={styles.cardRetryRow}>
                        <Button
                            disabled={retrying}
                            icon={<RefreshIcon />}
                            loading={retrying}
                            onClick={onRetry}
                            size="small"
                            theme="primary"
                            variant="outline"
                        >
                            一键重试
                        </Button>
                    </span>
                ) : null}
            </div>
        </article>
    );
}
