"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RadioGroup } from "tdesign-react";

import { GlobalDialog, confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import type { Template } from "@/modules/_workspace/_console/modules/dans/composables/_dans";
import { LibraryTextDialog } from "@/modules/_workspace/_index/modules/assets/components/library-text-dialog";
import {
    ExploreCard,
    type ExploreCardManagement,
    type ExploreCardStatus,
} from "@/modules/_workspace/_index/modules/explore/components/explore-card";
import { ExploreDetailModal } from "@/modules/_workspace/_index/modules/explore/components/explore-detail-modal";
import { type ExploreItem, exploreItemTitle } from "@/modules/_workspace/_index/modules/explore/composables/_explore";
import {
    DEMO_PUBLISH_SUCCESS_MESSAGE,
    type WorkVisibility,
    publishDemoTemplate,
    publishDemoWork,
    removeDemoWork,
    renameDemoWork,
    setDemoWorkVisibility,
    useDemoWorks,
} from "@/stores/_workspace/demo-works-store";

import type { CreateMediaFilter } from "../composables/_create";
import { CREATION_TASKS_QUERY_KEY, retryGenerationTask } from "../composables/_generation";
import styles from "../styles/create-view.module.css";

type WorkTask = {
    errorMessage?: string;
    id?: string;
    mediaType?: string;
    modelId?: string;
    prompt?: string;
    status?: string;
};

type WorkCard = {
    errorMessage?: string;
    item: ExploreItem;
    key: string;
    progress?: number;
    queuePosition?: number;
    status: ExploreCardStatus;
    taskId?: string;
};

type RetryPatch = {
    status: string;
};

type CreateShowcaseFeedProps = {
    heading?: string;
    items: readonly ExploreItem[];
    localRetry?: boolean;
    mediaType: CreateMediaFilter;
    publishable?: boolean;
    tasks?: readonly WorkTask[];
};

const TASK_COVERS: Readonly<Record<string, string>> = {
    "task-audio-004": "/demo/library/podcast-desk.jpg",
    "task-audio-009": "/demo/library/podcast-mic.jpg",
    "task-img-003": "/demo/library/coffee-cup.jpg",
    "task-video-005": "/demo/generated/pour-over.jpg",
    "task-video-007": "/demo/library/city-night-aerial.jpg",
};

const KIND_COVERS: Readonly<Record<"audio" | "image" | "video", string>> = {
    audio: "/demo/library/podcast-mic.jpg",
    image: "/demo/library/ai-fallback.jpg",
    video: "/demo/library/city-night-aerial.jpg",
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
    if (status === "queued") {
        return "queued";
    }
    if (status === "succeeded") {
        return "completed";
    }

    return "generating";
}

function taskProgress(status?: string): number | undefined {
    if (status === "retry_queued") {
        return 12;
    }
    if (status === "dispatching") {
        return 18;
    }
    if (status === "provider_running") {
        return 45;
    }
    if (status === "downloading") {
        return 82;
    }
    if (status === "archiving") {
        return 94;
    }

    return undefined;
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

export function CreateShowcaseFeed({
    heading = "我的作品",
    items,
    localRetry = false,
    mediaType,
    publishable = false,
    tasks = [],
}: CreateShowcaseFeedProps) {
    // 发现页把作品与任务收敛到同一卡片网格，状态只影响封面与操作
    const [selectedItem, setSelectedItem] = useState<ExploreItem | null>(null);
    const [retryPatches, setRetryPatches] = useState<Record<string, RetryPatch>>({});
    const [renamingWork, setRenamingWork] = useState<ExploreItem | null>(null);
    const [visibilityWork, setVisibilityWork] = useState<ExploreItem | null>(null);
    const [visibilityValue, setVisibilityValue] = useState<WorkVisibility>("private");
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const demoWorks = useDemoWorks();
    const demoWorkByAssetId = useMemo(() => new Map(demoWorks.map((work) => [work.assetId, work])), [demoWorks]);
    const retry = useMutation({
        mutationFn: retryGenerationTask,
        onError: (error) => prompt.error(consoleErrorMessage(error)),
        onSuccess: (_task, taskId) => {
            setRetryPatches((patches) => ({ ...patches, [taskId]: { status: "retry_queued" } }));
            prompt.success("已提交重新生成。");
            void queryClient.invalidateQueries({ queryKey: CREATION_TASKS_QUERY_KEY });
        },
    });
    const { isPending: retryPending, mutate: retryMutate, variables: retryVariables } = retry;
    const visibleItems = useMemo(
        () => items.filter((item) => mediaType === "ALL" || item.kind?.toLowerCase() === mediaType.toLowerCase()),
        [items, mediaType],
    );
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
    const completedCards = useMemo<WorkCard[]>(
        () =>
            visibleItems.map((item) => ({
                item,
                key: item.assetId,
                status: "completed",
            })),
        [visibleItems],
    );
    const taskCards = useMemo<WorkCard[]>(
        () =>
            visibleTasks.map((task, index) => {
                const kind = mediaKind(task);
                const status = cardStatus(retryPatches[task.id]?.status ?? task.status);
                const templates = visibleItems.filter((item) => item.kind === kind);
                const template = templates.length > 0 ? templates[index % templates.length] : undefined;
                const fallbackTitle = taskFallbackTitle(kind);

                return {
                    errorMessage: status === "failed" ? task.errorMessage : undefined,
                    item: {
                        assetId: `generation-${task.id}`,
                        authorAvatar: template?.authorAvatar,
                        authorName: template?.authorName,
                        kind,
                        likeCount: 0,
                        model: task.modelId,
                        prompt: task.prompt?.trim() || "未填写提示词",
                        status,
                        thumbnailUrl: TASK_COVERS[task.id] ?? template?.thumbnailUrl ?? KIND_COVERS[kind],
                        title: taskTitle(task.prompt, fallbackTitle),
                        viewCount: 0,
                        waveformSeed: template?.waveformSeed,
                    },
                    key: task.id,
                    progress:
                        status === "generating"
                            ? taskProgress(retryPatches[task.id]?.status ?? task.status)
                            : undefined,
                    queuePosition: status === "queued" ? 2 : undefined,
                    status,
                    taskId: task.id,
                };
            }),
        [retryPatches, visibleItems, visibleTasks],
    );
    const cards = useMemo(
        () => [
            ...completedCards.slice(0, 1),
            ...taskCards.filter((card) => card.status === "generating").slice(0, 1),
            ...taskCards.filter((card) => card.status === "queued"),
            ...taskCards.filter((card) => card.status === "failed"),
            ...taskCards.filter((card) => card.status === "cancelled"),
            ...taskCards.filter((card) => card.status === "generating").slice(1),
            ...completedCards.slice(1),
        ],
        [completedCards, taskCards],
    );
    const openDetail = useCallback((item: ExploreItem, trigger: HTMLButtonElement) => {
        triggerRef.current = trigger;
        setSelectedItem(item);
    }, []);
    const closeDetail = useCallback(() => {
        setSelectedItem(null);
        const trigger = triggerRef.current;

        window.requestAnimationFrame(() => trigger?.focus());
    }, []);
    const retryTask = useCallback(
        (taskId: string) => {
            if (localRetry) {
                setRetryPatches((patches) => ({ ...patches, [taskId]: { status: "retry_queued" } }));
                prompt.success("已提交重新生成。");
                return;
            }

            retryMutate(taskId);
        },
        [localRetry, prompt, retryMutate],
    );
    const deleteWork = useCallback(
        (item: ExploreItem) => {
            const title = exploreItemTitle(item);

            confirmGlobalDialog({
                confirmText: "删除",
                content: `删除「${title}」后将无法恢复。`,
                danger: true,
                onConfirm: () => {
                    removeDemoWork(item.assetId);
                    prompt.success("作品已删除。");
                },
                title: "删除作品",
            });
        },
        [prompt],
    );
    const publishTemplate = useCallback(
        (item: ExploreItem) => {
            const modelId = item.modelId?.trim() || item.model?.trim();
            const template: Template = {
                description: item.prompt?.trim() || undefined,
                id: `template-demo-${item.assetId}`,
                mediaType: item.kind ?? undefined,
                metadata: {
                    modelId,
                    previewUrl: item.thumbnailUrl?.trim() || undefined,
                },
                prompt: item.prompt?.trim() || undefined,
                publishedAt: new Date().toISOString(),
                settings: {
                    duration: item.durationMs ? Math.max(1, Math.round(item.durationMs / 1000)) : undefined,
                    modelId,
                    ratio: item.aspectRatio?.trim() || undefined,
                    resolution: item.resolution?.trim() || undefined,
                },
                status: "published",
                title: exploreItemTitle(item),
                visibility: "public",
            };

            publishDemoTemplate(template);
            prompt.success("已发布至 AI 模板");
        },
        [prompt],
    );
    const publishToExplore = useCallback(
        (item: ExploreItem) => {
            publishDemoWork(item);
            prompt.success(DEMO_PUBLISH_SUCCESS_MESSAGE);
        },
        [prompt],
    );
    const openVisibility = useCallback(
        (item: ExploreItem) => {
            const work = demoWorkByAssetId.get(item.assetId);

            setVisibilityWork(item);
            setVisibilityValue(work?.visibility ?? (item.visibility === "public" ? "public" : "private"));
        },
        [demoWorkByAssetId],
    );
    const managementFor = useCallback(
        (card: WorkCard): ExploreCardManagement | undefined => {
            if (!publishable || card.status !== "completed") {
                return undefined;
            }

            const work = demoWorkByAssetId.get(card.item.assetId);

            if (!work) {
                return undefined;
            }

            return {
                onDelete: () => deleteWork(card.item),
                onPublishTemplate: () => publishTemplate(card.item),
                onPublishToExplore: () => publishToExplore(card.item),
                onRename: () => setRenamingWork(card.item),
                onVisibilityChange: () => openVisibility(card.item),
                published: work.visibility === "public",
            };
        },
        [deleteWork, demoWorkByAssetId, openVisibility, publishable, publishTemplate, publishToExplore],
    );
    const renameWork = useCallback(
        async (title: string): Promise<boolean> => {
            if (!renamingWork) {
                return false;
            }

            renameDemoWork(renamingWork.assetId, title);
            prompt.success("作品已重命名。");
            return true;
        },
        [prompt, renamingWork],
    );
    const saveVisibility = useCallback(() => {
        if (!visibilityWork) {
            return;
        }

        setDemoWorkVisibility(visibilityWork.assetId, visibilityValue);
        prompt.success(visibilityValue === "public" ? "已公开到探索。" : "已设为仅自己可见。");
        setVisibilityWork(null);
    }, [prompt, visibilityValue, visibilityWork]);

    return (
        <>
            <section className={styles.publicWorksSection} data-testid="creation-work-feed">
                <div className={styles.publicWorksHeading}>
                    <span>{heading}</span>
                    <span className={styles.publicWorksCount}>{cards.length}</span>
                </div>
                <div
                    aria-live="polite"
                    className={styles.showcaseMasonry}
                    data-count={cards.length}
                    data-testid="creation-work-grid"
                >
                    {cards.map((card, index) => (
                        <ExploreCard
                            errorMessage={card.errorMessage}
                            item={card.item}
                            key={card.key}
                            management={managementFor(card)}
                            onOpen={card.status === "completed" ? openDetail : undefined}
                            onRetry={
                                card.taskId && (card.status === "failed" || card.status === "cancelled")
                                    ? () => retryTask(card.taskId as string)
                                    : undefined
                            }
                            priority={index < 4}
                            progress={card.progress}
                            queuePosition={card.queuePosition}
                            retrying={Boolean(card.taskId && retryPending && retryVariables === card.taskId)}
                            status={card.status}
                        />
                    ))}
                </div>
            </section>
            {selectedItem ? <ExploreDetailModal item={selectedItem} onClose={closeDetail} /> : null}
            {renamingWork ? (
                <LibraryTextDialog
                    description="修改后，发现页与探索页会同步显示新名称。"
                    initialValue={exploreItemTitle(renamingWork)}
                    key={renamingWork.assetId}
                    label="作品名称"
                    maxLength={60}
                    onClose={() => setRenamingWork(null)}
                    onSubmit={renameWork}
                    placeholder="输入作品名称"
                    title="重命名作品"
                />
            ) : null}
            <GlobalDialog
                confirmText="保存"
                onClose={() => setVisibilityWork(null)}
                onConfirm={saveVisibility}
                open={visibilityWork !== null}
                title="修改可见性"
                width={480}
            >
                <div className={styles.visibilityDialog}>
                    <p className={styles.visibilityHint}>选择作品在探索页的可见范围。</p>
                    <RadioGroup
                        onChange={(value) => setVisibilityValue(String(value) as WorkVisibility)}
                        options={[
                            { label: "仅自己可见", value: "private" },
                            { label: "公开到探索", value: "public" },
                        ]}
                        value={visibilityValue}
                    />
                </div>
            </GlobalDialog>
        </>
    );
}
