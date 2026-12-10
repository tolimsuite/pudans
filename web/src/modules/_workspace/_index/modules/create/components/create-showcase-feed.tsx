"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { confirmGlobalDialog } from "@/components/ui";
import { shareLink } from "@/composables/share";
import { useCopyToClipboard } from "@/hooks/ui/use-copy-to-clipboard";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { useConsoleSession } from "@/modules/_workspace/_console/composables/_session";
import { generationTaskProgress } from "@/modules/_workspace/_console/modules/dans/creation-tasks/composables/_task-status";
import type {
    ComposerMediaMode,
    ComposerModelOption,
} from "@/modules/_workspace/_index/components/floating-chat-composer/composer-types";
import { unpublishWork } from "@/modules/_workspace/_index/composables/_work";
import type { WorkspaceAsset } from "@/modules/_workspace/_index/composables/_workspace-assets";
import { useWorkspaceAssetUrl } from "@/modules/_workspace/_index/modules/assets/composables/_asset-url";
import {
    ExploreCard,
    type ExploreCardStatus,
} from "@/modules/_workspace/_index/modules/explore/components/explore-card";
import { ExploreDetailModal } from "@/modules/_workspace/_index/modules/explore/components/explore-detail-modal";
import {
    EXPLORE_FEED_QUERY_KEY,
    type ExploreItem,
    exploreItemTitle,
} from "@/modules/_workspace/_index/modules/explore/composables/_explore";
import {
    INDEX_PAGE_KEYS,
    indexExploreWorkHref,
    indexGenerationHref,
    indexPageHref,
} from "@/routes/(_workspace)/(_index)/paths";

import {
    CREATE_MY_PUBLISHED_WORKS_QUERY_KEY,
    CREATE_PUBLIC_WORKS_QUERY_KEY,
    CREATE_RESULT_ASSETS_QUERY_KEY,
    type CreateMediaFilter,
} from "../composables/_create";
import { CREATION_TASKS_QUERY_KEY, retryGenerationTask, selfPublishGeneratedWork } from "../composables/_generation";
import styles from "../styles/create-view.module.css";

type WorkTask = {
    createdAt?: string;
    errorMessage?: string;
    finishedAt?: string;
    id?: string;
    mediaType?: string;
    modelId?: string;
    prompt?: string;
    resultAssetIds?: readonly string[];
    status?: string;
};

type WorkCard = {
    errorMessage?: string;
    item: ExploreItem;
    key: string;
    progress?: number;
    resultAsset?: WorkspaceAsset;
    status: ExploreCardStatus;
    taskId?: string;
};

type ComposerModelsByMediaMode = Partial<Record<ComposerMediaMode, readonly ComposerModelOption[]>>;

type RetryPatch = {
    status: string;
};

type CreateShowcaseFeedProps = {
    items: readonly ExploreItem[];
    mediaType: CreateMediaFilter;
    modelsByMediaMode: ComposerModelsByMediaMode;
    myPublishedWorkIds: ReadonlySet<string>;
    resultAssets?: readonly WorkspaceAsset[];
    tasks?: readonly WorkTask[];
};

const TASK_TITLE_MAX_LENGTH = 22;

function mediaKind(task: WorkTask): "audio" | "image" | "video" {
    return task.mediaType === "audio" || task.mediaType === "video" ? task.mediaType : "image";
}

function cardStatus(status?: string): ExploreCardStatus {
    if (status === "failed") {
        return "failed";
    }
    if (status === "cancelled") {
        return "cancelled";
    }
    if (status === "queued" || status === "retry_queued") {
        return "queued";
    }
    if (status === "succeeded") {
        return "completed";
    }

    return "generating";
}

function taskTitle(prompt: string | undefined, fallback: string): string {
    const firstSentence = prompt
        ?.trim()
        .split(/[。！？!?；;\n]/)[0]
        ?.trim();

    if (!firstSentence) {
        return fallback;
    }

    return firstSentence.length > TASK_TITLE_MAX_LENGTH
        ? `${firstSentence.slice(0, TASK_TITLE_MAX_LENGTH)}…`
        : firstSentence;
}

function taskFallbackTitle(kind: "audio" | "image" | "video"): string {
    return kind === "audio" ? "新的音频任务" : kind === "video" ? "新的视频任务" : "新的图片任务";
}

function cardShareUrl(card: WorkCard): string {
    const path = card.taskId
        ? indexGenerationHref(card.taskId)
        : card.item.workId
          ? indexExploreWorkHref(card.item.workId)
          : null;

    return path ? new URL(path, window.location.origin).toString() : window.location.href;
}

// 任务只记录模型标识，展示时回查创作目录里的模型名称。
function taskModelLabel(task: WorkTask, modelsByMediaMode: ComposerModelsByMediaMode): string | undefined {
    const modelId = task.modelId?.trim();

    if (!modelId) {
        return undefined;
    }

    const option = (modelsByMediaMode[mediaKind(task)] ?? []).find(
        (candidate) =>
            candidate.id === modelId ||
            candidate.requestId === modelId ||
            candidate.id.toLowerCase() === modelId.toLowerCase() ||
            candidate.requestId?.toLowerCase() === modelId.toLowerCase(),
    );

    return option?.label ?? modelId;
}

type TaskResultCardProps = {
    asset: WorkspaceAsset;
    item: ExploreItem;
    onGoAssets: () => void;
    onOpen: (item: ExploreItem, trigger: HTMLButtonElement) => void;
    onShare: () => void;
    priority: boolean;
    sharing: boolean;
};

// 每个结果卡片单独读取签名地址，避免在列表循环中调用 Hook。
function TaskResultCard({ asset, item, onGoAssets, onOpen, onShare, priority, sharing }: TaskResultCardProps) {
    const urlQuery = useWorkspaceAssetUrl(asset.storageFileId);
    const playbackUrl = urlQuery.data?.trim() || undefined;
    const resolvedItem: ExploreItem = {
        ...item,
        playbackUrl,
        thumbnailUrl: item.kind === "image" ? playbackUrl : undefined,
    };

    return (
        <ExploreCard
            item={resolvedItem}
            onGoAssets={onGoAssets}
            onOpen={onOpen}
            onShare={onShare}
            priority={priority}
            sharing={sharing}
            status="completed"
        />
    );
}

export function CreateShowcaseFeed({
    items,
    mediaType,
    modelsByMediaMode,
    myPublishedWorkIds,
    resultAssets = [],
    tasks = [],
}: CreateShowcaseFeedProps) {
    // 作品与生成任务共用卡片网格，任务只展示真实状态和重试入口
    const router = useRouter();
    const { copy } = useCopyToClipboard();
    const [selectedDetail, setSelectedDetail] = useState<{ card: WorkCard; item: ExploreItem } | null>(null);
    const [retryPatches, setRetryPatches] = useState<Record<string, RetryPatch>>({});
    const [sharingKey, setSharingKey] = useState<string | null>(null);
    const [publishedAssetIds, setPublishedAssetIds] = useState<Set<string>>(new Set());
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const prompt = useMessagePrompt();
    const sessionQuery = useConsoleSession();
    const queryClient = useQueryClient();
    const currentAuthorName =
        sessionQuery.data?.username?.trim() || sessionQuery.data?.displayName?.trim() || "当前用户";
    const currentAuthorAvatar = sessionQuery.data?.avatar?.trim() || undefined;
    const currentAuthorAliases = useMemo(() => {
        const aliases = new Set<string>();
        const username = sessionQuery.data?.username?.trim();
        const displayName = sessionQuery.data?.displayName?.trim();

        if (username) {
            aliases.add(username);
        }
        if (displayName) {
            aliases.add(displayName);
        }

        return aliases;
    }, [sessionQuery.data?.displayName, sessionQuery.data?.username]);
    const retry = useMutation({
        mutationFn: retryGenerationTask,
        onError: (error) => prompt.error(consoleErrorMessage(error)),
        onSuccess: (_task, taskId) => {
            setRetryPatches((patches) => ({ ...patches, [taskId]: { status: "retry_queued" } }));
            prompt.success("已提交重新生成。");
            void queryClient.invalidateQueries({ queryKey: CREATION_TASKS_QUERY_KEY });
        },
    });
    const publishMutation = useMutation({
        mutationFn: selfPublishGeneratedWork,
        onError: (error) => prompt.error(consoleErrorMessage(error)),
        onSuccess: (_work, variables) => {
            setPublishedAssetIds((current) => new Set(current).add(variables.resultAssetId));
            prompt.success("已发布到探索页。");
            void queryClient.invalidateQueries({ queryKey: CREATE_PUBLIC_WORKS_QUERY_KEY });
            void queryClient.invalidateQueries({ queryKey: CREATE_RESULT_ASSETS_QUERY_KEY });
            void queryClient.invalidateQueries({ queryKey: EXPLORE_FEED_QUERY_KEY });
        },
    });
    const unpublishMutation = useMutation({
        mutationFn: (input: { assetId?: string; workId: string }) => unpublishWork(input.workId),
        onError: (error) => prompt.error(consoleErrorMessage(error)),
        onSuccess: (_work, input) => {
            const assetId = input.assetId;

            if (assetId) {
                setPublishedAssetIds((current) => {
                    const next = new Set(current);

                    next.delete(assetId);
                    return next;
                });
            }
            prompt.success("作品已下架。");
            setSelectedDetail(null);
            void queryClient.invalidateQueries({ queryKey: CREATE_PUBLIC_WORKS_QUERY_KEY });
            void queryClient.invalidateQueries({ queryKey: CREATE_MY_PUBLISHED_WORKS_QUERY_KEY });
            void queryClient.invalidateQueries({ queryKey: CREATE_RESULT_ASSETS_QUERY_KEY });
            void queryClient.invalidateQueries({ queryKey: EXPLORE_FEED_QUERY_KEY });
        },
    });
    const { isPending: retryPending, mutate: retryMutate, variables: retryVariables } = retry;
    const visibleItems = useMemo(
        () =>
            items
                .filter((item) => mediaType === "ALL" || item.kind?.toLowerCase() === mediaType.toLowerCase())
                .map((item) => {
                    const authorName = item.authorName?.trim();

                    return authorName && currentAuthorAliases.has(authorName)
                        ? {
                              ...item,
                              authorAvatar: currentAuthorAvatar ?? item.authorAvatar,
                              authorName: currentAuthorName,
                          }
                        : item;
                }),
        [currentAuthorAliases, currentAuthorAvatar, currentAuthorName, items, mediaType],
    );
    const assetsById = useMemo(() => new Map(resultAssets.map((asset) => [asset.id, asset])), [resultAssets]);
    const assetsByTaskId = useMemo(() => {
        const grouped = new Map<string, WorkspaceAsset[]>();

        for (const asset of resultAssets) {
            const taskId = asset.generationTaskId?.trim();

            if (!taskId) {
                continue;
            }

            const group = grouped.get(taskId);

            if (group) {
                group.push(asset);
            } else {
                grouped.set(taskId, [asset]);
            }
        }

        return grouped;
    }, [resultAssets]);
    const visibleTasks = useMemo<Array<WorkTask & { id: string }>>(
        () =>
            tasks.filter(
                (task): task is WorkTask & { id: string } =>
                    Boolean(task.id) &&
                    task.status !== "succeeded" &&
                    (mediaType === "ALL" || task.mediaType?.toLowerCase() === mediaType.toLowerCase()),
            ),
        [mediaType, tasks],
    );
    const succeededTasks = useMemo<Array<WorkTask & { id: string }>>(
        () =>
            tasks.filter(
                (task): task is WorkTask & { id: string } =>
                    Boolean(task.id) &&
                    task.status === "succeeded" &&
                    (mediaType === "ALL" || task.mediaType?.toLowerCase() === mediaType.toLowerCase()),
            ),
        [mediaType, tasks],
    );
    const completedCards = useMemo<WorkCard[]>(
        () =>
            visibleItems.map((item) => ({
                item,
                key: item.assetId,
                status: "completed",
            })),
        [visibleItems],
    );
    const completedTaskCards = useMemo<WorkCard[]>(() => {
        const seenAssetIds = new Set(visibleItems.map((item) => item.assetId));
        const cards: WorkCard[] = [];

        for (const task of succeededTasks) {
            const assets = new Map<string, WorkspaceAsset>();

            for (const assetId of task.resultAssetIds ?? []) {
                const asset = assetsById.get(assetId);

                if (asset) {
                    assets.set(asset.id, asset);
                }
            }
            for (const asset of assetsByTaskId.get(task.id) ?? []) {
                assets.set(asset.id, asset);
            }

            for (const asset of assets.values()) {
                if (seenAssetIds.has(asset.id)) {
                    continue;
                }

                seenAssetIds.add(asset.id);
                const kind = mediaKind(task);
                const prompt = task.prompt?.trim() || asset.prompt?.trim() || undefined;

                cards.push({
                    item: {
                        aspectRatio: asset.width && asset.height ? `${asset.width}:${asset.height}` : undefined,
                        assetId: asset.id,
                        authorAvatar: currentAuthorAvatar,
                        authorName: currentAuthorName,
                        createdAt: asset.createdAt ?? task.finishedAt ?? task.createdAt,
                        durationMs: asset.durationMs,
                        height: asset.height,
                        kind: asset.kind ?? kind,
                        model: taskModelLabel(task, modelsByMediaMode),
                        modelId: task.modelId,
                        prompt,
                        status: "completed",
                        title: taskTitle(prompt, taskFallbackTitle(kind)),
                        width: asset.width,
                    },
                    key: `task-result-${asset.id}`,
                    resultAsset: asset,
                    status: "completed",
                    taskId: task.id,
                });
            }
        }

        return cards;
    }, [
        assetsById,
        assetsByTaskId,
        currentAuthorAvatar,
        currentAuthorName,
        modelsByMediaMode,
        succeededTasks,
        visibleItems,
    ]);
    const taskCards = useMemo<WorkCard[]>(
        () =>
            visibleTasks.map((task) => {
                const kind = mediaKind(task);
                const rawStatus = retryPatches[task.id]?.status ?? task.status;
                const status = cardStatus(rawStatus);

                return {
                    errorMessage: status === "failed" ? task.errorMessage : undefined,
                    item: {
                        assetId: `generation-${task.id}`,
                        authorAvatar: currentAuthorAvatar,
                        authorName: currentAuthorName,
                        kind,
                        model: taskModelLabel(task, modelsByMediaMode),
                        prompt: task.prompt?.trim() || undefined,
                        status,
                        title: taskTitle(task.prompt, taskFallbackTitle(kind)),
                    },
                    key: task.id,
                    progress: status === "generating" ? generationTaskProgress(rawStatus) : undefined,
                    status,
                    taskId: task.id,
                };
            }),
        [currentAuthorAvatar, currentAuthorName, modelsByMediaMode, retryPatches, visibleTasks],
    );
    const cards = useMemo(() => {
        const completed = [...completedCards, ...completedTaskCards];
        const newestTaskId = tasks.find((task) => task.id)?.id;
        const pinnedTaskCard = newestTaskId
            ? [...taskCards, ...completedTaskCards].find((card) => card.taskId === newestTaskId)
            : undefined;

        const ordered = [
            ...completed.slice(0, 1),
            ...taskCards.filter((card) => card.status === "generating").slice(0, 1),
            ...taskCards.filter((card) => card.status === "queued"),
            ...taskCards.filter((card) => card.status === "failed"),
            ...taskCards.filter((card) => card.status === "cancelled"),
            ...taskCards.filter((card) => card.status === "generating").slice(1),
            ...completed.slice(1),
        ];

        // 最新任务固定置顶，避免被公开作品与旧任务挤到后面
        return pinnedTaskCard
            ? [pinnedTaskCard, ...ordered.filter((card) => card.key !== pinnedTaskCard.key)]
            : ordered;
    }, [completedCards, completedTaskCards, taskCards, tasks]);
    const openDetail = useCallback((card: WorkCard, item: ExploreItem, trigger: HTMLButtonElement) => {
        triggerRef.current = trigger;
        setSelectedDetail({ card, item });
    }, []);
    const closeDetail = useCallback(() => {
        setSelectedDetail(null);
        const trigger = triggerRef.current;

        window.requestAnimationFrame(() => trigger?.focus());
    }, []);
    const goAssets = () => router.push(indexPageHref(INDEX_PAGE_KEYS.assets));
    const shareCard = async (card: WorkCard) => {
        if (sharingKey) {
            return;
        }

        setSharingKey(card.key);
        try {
            const outcome = await shareLink({
                copy,
                title: exploreItemTitle(card.item),
                url: cardShareUrl(card),
            });

            if (outcome === "cancelled") {
                return;
            }
            if (outcome === "failed") {
                prompt.error("复制分享链接失败，请手动复制浏览器地址。");
                return;
            }

            prompt.success(outcome === "shared" ? "分享成功。" : "分享链接已复制。");
        } finally {
            setSharingKey(null);
        }
    };
    const requestPublish = (card: WorkCard) => {
        if (!card.taskId || !card.resultAsset) {
            return;
        }

        confirmGlobalDialog({
            title: "发布到探索",
            content: `将“${exploreItemTitle(card.item)}”公开到探索页，所有人都可以看到。`,
            confirmText: "发布",
            onConfirm: () => {
                publishMutation.mutate({
                    generationTaskId: card.taskId as string,
                    resultAssetId: card.resultAsset?.id as string,
                    title: card.item.title?.trim() || undefined,
                });
            },
        });
    };
    const requestUnpublish = (workId: string, assetId?: string) => {
        confirmGlobalDialog({
            title: "下架作品",
            content: "下架后作品会从探索页移除，生成结果和作品记录仍会保留，可再次发布。",
            confirmText: "下架",
            danger: true,
            onConfirm: () => unpublishMutation.mutate({ assetId, workId }),
        });
    };

    return (
        <>
            <section className={styles.publicWorksSection} data-testid="creation-work-feed">
                <div
                    aria-live="polite"
                    className={styles.showcaseMasonry}
                    data-count={cards.length}
                    data-testid="creation-work-grid"
                >
                    {cards.map((card, index) =>
                        card.resultAsset ? (
                            <TaskResultCard
                                asset={card.resultAsset}
                                item={card.item}
                                key={card.key}
                                onGoAssets={goAssets}
                                onOpen={(item, trigger) => openDetail(card, item, trigger)}
                                onShare={() => void shareCard(card)}
                                priority={index < 4}
                                sharing={sharingKey === card.key}
                            />
                        ) : (
                            <ExploreCard
                                errorMessage={card.errorMessage}
                                item={card.item}
                                key={card.key}
                                onGoAssets={card.status === "completed" ? goAssets : undefined}
                                onOpen={card.taskId ? undefined : (item, trigger) => openDetail(card, item, trigger)}
                                onRetry={
                                    card.taskId && (card.status === "failed" || card.status === "cancelled")
                                        ? () => retryMutate(card.taskId as string)
                                        : undefined
                                }
                                priority={index < 4}
                                progress={card.progress}
                                retrying={Boolean(card.taskId && retryPending && retryVariables === card.taskId)}
                                onShare={card.status === "completed" ? () => void shareCard(card) : undefined}
                                onUnpublish={
                                    card.item.workId && myPublishedWorkIds.has(card.item.workId)
                                        ? () => requestUnpublish(card.item.workId as string, card.item.assetId)
                                        : undefined
                                }
                                sharing={sharingKey === card.key}
                                status={card.status}
                                unpublishing={Boolean(
                                    card.item.workId &&
                                    unpublishMutation.isPending &&
                                    unpublishMutation.variables?.workId === card.item.workId,
                                )}
                            />
                        ),
                    )}
                </div>
            </section>
            {selectedDetail ? (
                <ExploreDetailModal
                    item={selectedDetail.item}
                    onClose={closeDetail}
                    onPublish={
                        selectedDetail.card.taskId && selectedDetail.card.resultAsset
                            ? () => requestPublish(selectedDetail.card)
                            : undefined
                    }
                    onUnpublish={
                        selectedDetail.item.workId && myPublishedWorkIds.has(selectedDetail.item.workId)
                            ? () => requestUnpublish(selectedDetail.item.workId as string, selectedDetail.item.assetId)
                            : undefined
                    }
                    published={
                        selectedDetail.card.resultAsset
                            ? publishedAssetIds.has(selectedDetail.card.resultAsset.id)
                            : Boolean(selectedDetail.item.workId && myPublishedWorkIds.has(selectedDetail.item.workId))
                    }
                    publishing={
                        publishMutation.isPending &&
                        Boolean(selectedDetail.card.resultAsset) &&
                        publishMutation.variables?.resultAssetId === selectedDetail.card.resultAsset?.id
                    }
                    unpublishing={Boolean(
                        selectedDetail.item.workId &&
                        unpublishMutation.isPending &&
                        unpublishMutation.variables?.workId === selectedDetail.item.workId,
                    )}
                />
            ) : null}
        </>
    );
}
