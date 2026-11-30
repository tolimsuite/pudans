"use client";

import { useEffect, useRef, useState } from "react";

import Image from "next/image";
import { useRouter } from "next/navigation";

import { useQueryClient } from "@tanstack/react-query";
import { Layers2, Trash2 } from "lucide-react";
import { MessagePlugin } from "tdesign-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { INDEX_PAGE_KEYS, indexPageHref } from "@/routes/(_workspace)/(_index)/paths";

import { AiChatComposer } from "../../components/ai-chat-composer";
import { creationModelsForFeature, resolveCreationModel } from "../../components/ai-chat-composer/chat-input-catalog";
import type { AiChatComposerRequest, AiChatComposerVariant } from "../../components/ai-chat-composer/chat-input-types";
import { conversationTitleFromPrompt } from "../../components/conversation/conversation-utils";
import { TypewriterText } from "../../components/typewriter-text";
import {
    CONVERSATION_PROJECTS_QUERY_KEY,
    CONVERSATION_SESSIONS_QUERY_KEY,
    CONVERSATION_SUMMARY_QUERY_KEY,
    type ConversationProject,
    createConversationSession,
    startConversationRun,
    uploadConversationAssets,
} from "../../composables/_conversation";
import {
    DEFAULT_DANS_PREFILL_NOTICE,
    type DansComposerPrefill,
    clearDansComposerPrefill,
    readDansComposerPrefill,
} from "../../composables/_dans-prefill";
import {
    CREATION_CATALOG_QUERY_KEY,
    CREATION_TASKS_QUERY_KEY,
    creationModelLogicalId,
    creationSettings,
    creationVideoDefaults,
    getCreationCatalog,
    resolveCreationOperation,
    startCreationGeneration,
} from "../create/composables/_generation";
import { DansGenerationThread, type DansGenerationTurn } from "./components/dans-generation-thread";
import { DansMockThread, type DansMockTurn } from "./components/dans-mock-thread";
import { CHAT_RECOMMENDATIONS, WORK_RECOMMENDATIONS } from "./composables/_dans";
import styles from "./styles/dans.module.css";

const MOCK_RESULT_DURATION: Record<string, number> = {
    ppt: 3200,
    video: 1700,
};

const DEFAULT_MOCK_RESULT_DURATION = 1300;

// 对话与工作模式共用同一条提交链路：先建会话，再上传素材并启动运行。
export function DansView() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const [prefill, setPrefill] = useState<DansComposerPrefill | null>(() => readDansComposerPrefill());
    const [variant, setVariant] = useState<AiChatComposerVariant>(() => (prefill ? "work" : "chat"));
    const [prompt, setPrompt] = useState(() => prefill?.prompt ?? "");
    const [project, setProject] = useState<ConversationProject | null>(null);
    const [turns, setTurns] = useState<DansMockTurn[]>([]);
    const [generationTurns, setGenerationTurns] = useState<DansGenerationTurn[]>([]);
    const threadRef = useRef<HTMLDivElement>(null);
    const turnSequenceRef = useRef(0);
    const title = variant === "work" ? "DANS 工作，让 AI 帮你干活" : "有什么我能帮你的吗？";
    const recommendations = variant === "work" ? WORK_RECOMMENDATIONS : CHAT_RECOMMENDATIONS;
    const hasTurns = turns.length > 0 || generationTurns.length > 0;
    const hasRunningTurn = turns.some((turn) => turn.status === "running");
    const lastTurnStatus = turns.at(-1)?.status;
    const selectVariant = (nextVariant: AiChatComposerVariant) => {
        if (nextVariant === variant) {
            return;
        }

        setVariant(nextVariant);
        setPrompt("");
    };

    useEffect(() => {
        if (prefill) {
            clearDansComposerPrefill();
        }
    }, [prefill]);

    useEffect(() => {
        if (!hasRunningTurn) {
            return;
        }

        const timer = window.setInterval(() => {
            const now = Date.now();

            setTurns((currentTurns) =>
                currentTurns.map((turn) => {
                    if (turn.status !== "running") {
                        return turn;
                    }

                    const elapsed = now - turn.startedAt;
                    const progress = Math.min(100, Math.round((elapsed / turn.durationMs) * 100));

                    if (progress >= 100) {
                        return { ...turn, progress: 100, status: "done" };
                    }

                    return { ...turn, progress };
                }),
            );
        }, 140);

        return () => window.clearInterval(timer);
    }, [hasRunningTurn]);

    useEffect(() => {
        const thread = threadRef.current;

        if (thread) {
            thread.scrollTop = thread.scrollHeight;
        }
    }, [generationTurns.length, lastTurnStatus, turns.length]);

    const appendMockTurn = (request: AiChatComposerRequest) => {
        const capsule = request.capsule;

        if (!capsule) {
            return;
        }

        turnSequenceRef.current += 1;
        setTurns((currentTurns) => [
            ...currentTurns,
            {
                capsule,
                durationMs: MOCK_RESULT_DURATION[capsule.kind] ?? DEFAULT_MOCK_RESULT_DURATION,
                id: `dans-mock-${Date.now()}-${turnSequenceRef.current}`,
                params: request.params,
                progress: 0,
                prompt: request.prompt,
                recordingSeconds: request.recordingSeconds,
                skills: request.skills.length > 0 ? request.skills : [capsule],
                startedAt: Date.now(),
                status: "running",
            },
        ]);
    };

    const appendGenerationTurn = (request: AiChatComposerRequest, taskId: string) => {
        const capsule = request.capsule;

        if (!capsule || (capsule.kind !== "image" && capsule.kind !== "video")) {
            return;
        }

        const mediaMode = capsule.kind;
        turnSequenceRef.current += 1;
        setGenerationTurns((currentTurns) => [
            ...currentTurns,
            {
                capsule,
                id: `dans-generation-${Date.now()}-${turnSequenceRef.current}`,
                mediaMode,
                params: request.params,
                prompt: request.prompt,
                skills: request.skills.length > 0 ? request.skills : [capsule],
                startedAt: Date.now(),
                taskId,
            },
        ]);
    };

    const refreshConversationLists = async () => {
        // 会话、统计与项目同时失效，确保新会话立即出现在左侧栏。
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: CONVERSATION_PROJECTS_QUERY_KEY }),
            queryClient.invalidateQueries({ queryKey: CONVERSATION_SESSIONS_QUERY_KEY }),
            queryClient.invalidateQueries({ queryKey: CONVERSATION_SUMMARY_QUERY_KEY }),
        ]);
    };

    const handleSubmit = async (request: AiChatComposerRequest) => {
        const title = conversationTitleFromPrompt(request.prompt || request.capsule?.label || "新建对话");
        const mediaMode = request.capsule?.kind;

        if (mediaMode === "image" || mediaMode === "video") {
            try {
                await createConversationSession(title, request.projectId);

                await refreshConversationLists();

                const catalog = await queryClient.fetchQuery({
                    queryKey: CREATION_CATALOG_QUERY_KEY,
                    queryFn: getCreationCatalog,
                    staleTime: 60_000,
                });
                const mode = catalog.mediaModes?.find((item) => item.id === mediaMode);

                if (!mode) {
                    throw new Error("当前工作区未配置该生成类型。");
                }

                const modelChoice = resolveCreationModel(creationModelsForFeature(catalog, mediaMode), request.params);
                const model = modelChoice?.model;

                if (!model?.id) {
                    throw new Error("未找到可用的生成模型，请刷新后重试。");
                }

                const hasInput = request.files.length > 0;
                const toolMode = mediaMode === "image" ? (hasInput ? "edit" : "text") : hasInput ? "reference" : "text";
                const operation = resolveCreationOperation(mode, toolMode, hasInput, model.supportedModes);

                if (!operation) {
                    throw new Error("当前生成方式不在模型的可用操作范围内。");
                }

                const parameterKeys = (model.params ?? []).flatMap((parameter) =>
                    typeof parameter.key === "string" ? [parameter.key] : [],
                );
                const duration = Number.parseInt(request.params.duration ?? "", 10);
                const defaults = creationVideoDefaults(creationModelLogicalId(model));
                const task = await startCreationGeneration({
                    files: request.files,
                    mediaMode,
                    modelId: model.id,
                    operation,
                    prompt: request.prompt,
                    settings: creationSettings({
                        audioEnabled: request.params.audio ?? true,
                        audioSettings: { speed: 1, volume: 50 },
                        mediaMode,
                        multiCamera: false,
                        operation,
                        parameterKeys,
                        provider: model.provider,
                        quantity: request.params.quantity ?? 1,
                        settings: {
                            background: request.params.background ?? "auto",
                            duration: Number.isFinite(duration) ? duration : defaults.duration,
                            previewMode: request.params.previewMode ?? false,
                            ratio: request.params.ratio ?? "adaptive",
                            resolution: request.params.resolution || defaults.resolution || "",
                            size: request.params.size,
                        },
                    }),
                });

                if (!task.id) {
                    throw new Error("生成任务响应缺少任务标识。");
                }

                appendGenerationTurn(request, task.id);
                queryClient.invalidateQueries({ queryKey: CREATION_TASKS_QUERY_KEY });
                MessagePlugin.success("生成任务已提交。");
            } catch (error) {
                MessagePlugin.error(consoleErrorMessage(error, error instanceof Error ? error.message : "生成失败。"));
                throw error;
            }

            return;
        }

        if (request.capsule) {
            appendMockTurn(request);

            try {
                await createConversationSession(title, request.projectId);
                await refreshConversationLists();
            } catch (error) {
                MessagePlugin.error(consoleErrorMessage(error, "会话记录保存失败。"));
            }

            return;
        }

        try {
            const session = await createConversationSession(title, request.projectId);

            await refreshConversationLists();

            const assetIds = request.files.length > 0 ? await uploadConversationAssets(request.files) : [];
            const run = await startConversationRun({
                assetIds,
                content: request.prompt,
                modelId: request.modelId,
                reasoning: request.reasoning,
                sessionId: session.id,
            });

            setPrompt("");
            router.push(indexPageHref(INDEX_PAGE_KEYS.conversation, [session.id], run.id));
        } catch (error) {
            MessagePlugin.error(consoleErrorMessage(error, error instanceof Error ? error.message : "发送失败。"));
            throw error;
        }
    };

    return (
        <section aria-labelledby="dans-page-title" className={styles.page}>
            <div className={`${styles.content} ${hasTurns ? styles.contentActive : ""}`}>
                <header className={`${styles.hero} ${hasTurns ? styles.heroCompact : ""}`}>
                    {variant === "work" ? (
                        <div className={styles.avatar}>
                            <Image
                                alt=""
                                aria-hidden
                                height={40}
                                priority
                                src="/brand/icon-small.svg"
                                unoptimized
                                width={40}
                            />
                        </div>
                    ) : null}
                    <h1 className={styles.title} id="dans-page-title">
                        <TypewriterText key={variant} text={title} />
                    </h1>
                    <div aria-label="交互模式" className={styles.segmented} role="group">
                        <button
                            aria-pressed={variant === "chat"}
                            className={`${styles.segment} ${variant === "chat" ? styles.segmentActive : ""}`}
                            onClick={() => selectVariant("chat")}
                            type="button"
                        >
                            对话
                        </button>
                        <button
                            aria-pressed={variant === "work"}
                            className={`${styles.segment} ${variant === "work" ? styles.segmentActive : ""}`}
                            onClick={() => selectVariant("work")}
                            type="button"
                        >
                            工作
                        </button>
                    </div>
                </header>

                {hasTurns ? (
                    <div className={styles.thread} ref={threadRef}>
                        <div className={styles.threadToolbar}>
                            <span className={styles.threadHint}>本次会话的生成记录</span>
                            <button
                                className={styles.clearButton}
                                onClick={() => {
                                    setTurns([]);
                                    setGenerationTurns([]);
                                }}
                                type="button"
                            >
                                <Trash2 size={14} strokeWidth={1.8} />
                                清空记录
                            </button>
                        </div>
                        {generationTurns.length > 0 ? <DansGenerationThread turns={generationTurns} /> : null}
                        {turns.length > 0 ? <DansMockThread turns={turns} /> : null}
                    </div>
                ) : (
                    <div className={styles.recommendations}>
                        <span className={styles.recommendationLabel}>为你推荐</span>
                        <div className={styles.recommendationList}>
                            {recommendations.map((recommendation) => (
                                <button
                                    className={styles.recommendation}
                                    key={recommendation.prompt}
                                    onClick={() => setPrompt(recommendation.prompt)}
                                    type="button"
                                >
                                    {variant === "work" ? (
                                        <Layers2 className={styles.recommendationIcon} size={16} strokeWidth={1.8} />
                                    ) : null}
                                    {recommendation.title ? (
                                        <span className={styles.recommendationTitle}>{recommendation.title}</span>
                                    ) : null}
                                    <span className={styles.recommendationText}>{recommendation.prompt}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div className={styles.composerSlot}>
                    <AiChatComposer
                        initialCapsule={prefill?.capsule}
                        initialFeatureParams={prefill?.params}
                        key={variant}
                        onInitialPrefillApplied={() => {
                            MessagePlugin.success(prefill?.notice ?? DEFAULT_DANS_PREFILL_NOTICE);
                            setPrefill(null);
                        }}
                        onProjectChange={setProject}
                        onSubmit={handleSubmit}
                        onValueChange={setPrompt}
                        project={project}
                        value={prompt}
                        variant={variant}
                    />
                </div>
            </div>
        </section>
    );
}
