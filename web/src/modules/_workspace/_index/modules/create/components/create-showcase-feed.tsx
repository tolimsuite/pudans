"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import {
    ExploreCard,
    type ExploreCardStatus,
} from "@/modules/_workspace/_index/modules/explore/components/explore-card";
import { ExploreDetailModal } from "@/modules/_workspace/_index/modules/explore/components/explore-detail-modal";
import type { ExploreItem } from "@/modules/_workspace/_index/modules/explore/composables/_explore";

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
    status: ExploreCardStatus;
    taskId?: string;
};

type RetryPatch = {
    status: string;
};

type CreateShowcaseFeedProps = {
    heading?: string;
    items: readonly ExploreItem[];
    mediaType: CreateMediaFilter;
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

export function CreateShowcaseFeed({ heading = "我的作品", items, mediaType, tasks = [] }: CreateShowcaseFeedProps) {
    // 作品与生成任务共用卡片网格，任务只展示真实状态和重试入口
    const [selectedItem, setSelectedItem] = useState<ExploreItem | null>(null);
    const [retryPatches, setRetryPatches] = useState<Record<string, RetryPatch>>({});
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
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
            visibleTasks.map((task) => {
                const kind = mediaKind(task);
                const status = cardStatus(retryPatches[task.id]?.status ?? task.status);

                return {
                    errorMessage: status === "failed" ? task.errorMessage : undefined,
                    item: {
                        assetId: `generation-${task.id}`,
                        authorName: "我",
                        kind,
                        model: task.modelId,
                        prompt: task.prompt?.trim() || undefined,
                        status,
                        title: taskTitle(task.prompt, taskFallbackTitle(kind)),
                    },
                    key: task.id,
                    status,
                    taskId: task.id,
                };
            }),
        [retryPatches, visibleTasks],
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
                            onOpen={card.taskId ? undefined : openDetail}
                            onRetry={
                                card.taskId && (card.status === "failed" || card.status === "cancelled")
                                    ? () => retryMutate(card.taskId as string)
                                    : undefined
                            }
                            priority={index < 4}
                            retrying={Boolean(card.taskId && retryPending && retryVariables === card.taskId)}
                            status={card.status}
                        />
                    ))}
                </div>
            </section>
            {selectedItem ? <ExploreDetailModal item={selectedItem} onClose={closeDetail} /> : null}
        </>
    );
}
