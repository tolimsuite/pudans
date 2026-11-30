"use client";

import Link from "next/link";

import type { GenerationTaskSummary } from "@pudans-dev/api-client";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, ExternalLink, LoaderCircle, Sparkles } from "lucide-react";

import { indexGenerationHref } from "@/routes/(_workspace)/(_index)/paths";

import { ChatInputFeatureIcon } from "../../../components/ai-chat-composer/chat-input-feature-icon";
import type {
    AiChatComposerCapsule,
    AiChatComposerFeatureParams,
} from "../../../components/ai-chat-composer/chat-input-types";
import {
    getGenerationTaskStatus,
    isActiveGenerationTask,
} from "../../create/composables/_generation";
import { CreateGenerationTiles } from "../../create/components/create-generation-results";
import styles from "../styles/dans.module.css";
import { DansParamChips } from "./dans-param-chips";

const STATUS_LABELS: Record<string, string> = {
    archiving: "归档中",
    cancelled: "已取消",
    dispatching: "提交中",
    downloading: "下载中",
    failed: "失败",
    provider_running: "生成中",
    queued: "排队中",
    retry_queued: "重试排队",
    succeeded: "已完成",
};

export type DansGenerationTurn = {
    capsule: AiChatComposerCapsule;
    id: string;
    mediaMode: "image" | "video";
    params: AiChatComposerFeatureParams;
    prompt: string;
    skills: AiChatComposerCapsule[];
    startedAt: number;
    taskId: string;
};

type DansGenerationThreadProps = {
    turns: DansGenerationTurn[];
};

export function DansGenerationThread({ turns }: DansGenerationThreadProps) {
    return (
        <div className={styles.mockThread} data-testid="dans-generation-thread">
            {turns.map((turn) => (
                <DansGenerationTurnItem key={turn.id} turn={turn} />
            ))}
        </div>
    );
}

function DansGenerationTurnItem({ turn }: { turn: DansGenerationTurn }) {
    const statusQuery = useQuery({
        queryFn: () => getGenerationTaskStatus(turn.taskId),
        queryKey: ["index", "creation", "generation-status", turn.taskId],
        refetchInterval: (query) => (isActiveGenerationTask(query.state.data?.task ?? {}) ? 2500 : false),
    });
    const task = statusQuery.data?.task;
    const status = task?.status ?? "queued";
    const active = task ? isActiveGenerationTask(task) : true;
    const succeeded = status === "succeeded" && Boolean(task?.id);
    const error = task?.errorMessage ?? (statusQuery.isError ? "任务状态加载失败，请稍后重试。" : null);

    return (
        <article className={styles.mockTurn} data-result-kind={turn.capsule.kind} key={turn.id}>
            <div className={styles.mockUserRow}>
                <div className={styles.mockUserBubble}>
                    <div className={styles.mockUserSkillList}>
                        {turn.skills.map((skill) => (
                            <span className={styles.mockUserCapsule} key={skill.id}>
                                <ChatInputFeatureIcon kind={skill.kind} size={14} strokeWidth={1.8} />
                                {skill.label}
                            </span>
                        ))}
                    </div>
                    <p>{turn.prompt}</p>
                    <DansParamChips params={turn.params} recordingSeconds={null} />
                </div>
            </div>

            <div className={styles.mockAssistantRow}>
                <span className={styles.mockAssistantAvatar}>
                    <Sparkles size={16} strokeWidth={1.8} />
                </span>
                <div className={styles.mockResult}>
                    <div className={styles.mockResultHeader}>
                        <div className={styles.mockResultHeading}>
                            <strong>{succeeded ? "生成结果" : "生成任务"}</strong>
                        </div>
                        <span className={styles.mockResultState} data-done={succeeded}>
                            {succeeded ? (
                                <>
                                    <CircleCheck size={14} strokeWidth={2} />
                                    {STATUS_LABELS[status]}
                                </>
                            ) : (
                                <>
                                    <LoaderCircle size={14} strokeWidth={2} />
                                    {STATUS_LABELS[status] ?? status}
                                </>
                            )}
                        </span>
                    </div>
                    <p className={styles.mockResultDescription}>
                        任务 {turn.taskId}
                        {task?.modelId ? ` · ${task.modelId}` : ""}
                    </p>
                    {error ? <p className={styles.mockResultError}>{error}</p> : null}
                    {succeeded && task ? (
                        <CreateGenerationTiles tasks={[task as GenerationTaskSummary & { id: string }]} />
                    ) : active ? (
                        <div className={styles.mockRunning}>
                            <span className={styles.mockRunningIcon}>
                                <LoaderCircle size={18} strokeWidth={2} />
                            </span>
                            <div>
                                <strong>正在生成{turn.capsule.label}</strong>
                                <span>任务已提交，正在等待生成服务返回结果。</span>
                            </div>
                        </div>
                    ) : null}
                    <div className={styles.mockResultFooter}>
                        <ExternalLink size={14} strokeWidth={1.8} />
                        <Link className={styles.mockResultLink} href={indexGenerationHref(turn.taskId)}>
                            查看生成详情
                        </Link>
                    </div>
                </div>
            </div>
        </article>
    );
}
