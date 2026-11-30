"use client";

import Image from "next/image";

import {
    BrowseIcon,
    CloseCircleIcon,
    DeleteIcon,
    Edit1Icon,
    EllipsisIcon,
    ErrorCircleIcon,
    HeartFilledIcon,
    HeartIcon,
    PlayCircleIcon,
    QueueIcon,
    RefreshIcon,
    StarFilledIcon,
    StarIcon,
    UploadIcon,
} from "tdesign-icons-react";
import { Button, Dropdown, type DropdownOption, Loading, Tag } from "tdesign-react";

import { modelLabelOf } from "@/demo/_demo-model-registry";
import { formatCount } from "@/modules/_workspace/_console/composables/_format";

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

export type ExploreCardManagement = {
    onDelete: () => void;
    onPublishTemplate: () => void;
    onPublishToExplore: () => void;
    onRename: () => void;
    onVisibilityChange: () => void;
    published: boolean;
};

type ExploreCardProps = {
    coverAspectRatio?: string;
    errorMessage?: string;
    favoriteCount?: number;
    favorited?: boolean;
    item: ExploreItem;
    liked?: boolean;
    management?: ExploreCardManagement;
    onFavorite?: () => void;
    onLike?: () => void;
    onOpen?: (item: ExploreItem, trigger: HTMLButtonElement) => void;
    onRetry?: () => void;
    priority?: boolean;
    progress?: number;
    queuePosition?: number;
    retrying?: boolean;
    status?: ExploreCardStatus;
    statusLabel?: string;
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

export function ExploreCard({
    coverAspectRatio,
    errorMessage,
    favoriteCount = 0,
    favorited = false,
    item,
    liked = false,
    management,
    onFavorite,
    onLike,
    onOpen,
    onRetry,
    priority = false,
    progress,
    queuePosition,
    retrying = false,
    status,
    statusLabel,
}: ExploreCardProps) {
    // 卡片以独立按钮承载详情入口，重试操作保持为按钮避免嵌套
    const title = exploreItemTitle(item);
    const coverUrl = exploreItemCoverUrl(item);
    const duration = formatExploreMediaDuration(item.durationMs);
    const authorName = item.authorName?.trim() || "创作者信息不可用";
    const kindLabel = exploreKindLabel(item.kind);
    const likeCount = (item.likeCount ?? 0) + (liked ? 1 : 0);
    const stats = `${formatCount(likeCount)} 次点赞，${formatCount(item.viewCount)} 次浏览`;
    const modelLabel = modelLabelOf(item.model ?? undefined) ?? item.model;
    const resolvedStatus = status ?? (statusLabel ? "completed" : undefined);
    const resolvedFavoriteCount = favoriteCount + (favorited ? 1 : 0);
    const managementOptions: DropdownOption[] = management
        ? [
              {
                  content: management.published ? "已公开至探索" : "发布至探索",
                  disabled: management.published,
                  prefixIcon: <UploadIcon />,
                  value: "publish",
              },
              {
                  content: "重命名作品",
                  prefixIcon: <Edit1Icon />,
                  value: "rename",
              },
              {
                  content: "修改可见性",
                  prefixIcon: <BrowseIcon />,
                  value: "visibility",
              },
              {
                  content: "发布至 AI 模板",
                  prefixIcon: <UploadIcon />,
                  value: "template",
              },
              {
                  content: "删除作品",
                  prefixIcon: <DeleteIcon />,
                  theme: "error",
                  value: "delete",
              },
          ]
        : [];
    const statusText =
        resolvedStatus === "completed"
            ? `✓ ${statusLabel ?? "生成成功"}`
            : resolvedStatus === "generating"
              ? progress
                  ? `生成 ${progress}%`
                  : "生成中"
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
                    aria-label={`查看${kindLabel}作品 ${title}，${stats}`}
                    className={styles.workCardLink}
                    onClick={(event) => onOpen(item, event.currentTarget)}
                    type="button"
                />
            ) : null}
            <div
                className={`${styles.cover} ${resolvedStatus ? COVER_CLASSES[resolvedStatus] : ""}`}
                style={{ aspectRatio: coverAspectRatio }}
            >
                {coverUrl ? (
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
                {resolvedStatus === "generating" ? <span aria-hidden className={styles.coverShimmer} /> : null}
                {resolvedStatus === "generating" ? (
                    <span aria-label="任务生成中" className={styles.coverState} role="status">
                        <Loading loading size="28px" />
                    </span>
                ) : resolvedStatus === "queued" ? (
                    <span className={`${styles.coverState} ${styles.coverStateQueued}`}>
                        <QueueIcon size={24} />
                        <span>排队第 {queuePosition ?? 2} 位</span>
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
                    {management ? (
                        <span className={styles.cardManageAction}>
                            <Dropdown
                                minColumnWidth={188}
                                onClick={(option) => {
                                    if (option.value === "publish") {
                                        management.onPublishToExplore();
                                    }
                                    if (option.value === "rename") {
                                        management.onRename();
                                    }
                                    if (option.value === "visibility") {
                                        management.onVisibilityChange();
                                    }
                                    if (option.value === "template") {
                                        management.onPublishTemplate();
                                    }
                                    if (option.value === "delete") {
                                        management.onDelete();
                                    }
                                }}
                                options={managementOptions}
                                placement="bottom-right"
                                trigger="click"
                            >
                                <Button
                                    aria-label={`管理作品 ${title}`}
                                    icon={<EllipsisIcon />}
                                    shape="square"
                                    size="small"
                                    variant="text"
                                />
                            </Dropdown>
                        </span>
                    ) : null}
                </div>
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
                                {formatCount(likeCount)}
                            </Button>
                        ) : (
                            <span title={`${formatCount(likeCount)} 次点赞`}>
                                <HeartIcon size={13} />
                                {formatCount(likeCount)}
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
                                {formatCount(resolvedFavoriteCount)}
                            </Button>
                        ) : null}
                        <span title={`${formatCount(item.viewCount)} 次浏览`}>
                            <BrowseIcon size={14} />
                            {formatCount(item.viewCount)}
                        </span>
                    </span>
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
                            重新生成
                        </Button>
                    </span>
                ) : null}
            </div>
        </article>
    );
}
