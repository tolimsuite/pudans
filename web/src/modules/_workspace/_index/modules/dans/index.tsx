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
import { creationModelDefaultSettings } from "../../composables/_creation-parameters";
import {
    DEFAULT_DANS_PREFILL_NOTICE,
    type DansComposerPrefill,
    clearDansComposerPrefill,
    readDansComposerPrefill,
} from "../../composables/_dans-prefill";
import {
    CREATION_CATALOG_QUERY_KEY,
    CREATION_TASKS_QUERY_KEY,
    creationSettings,
    getCreationCatalog,
    resolveCreationOperation,
    startCreationGeneration,
} from "../create/composables/_generation";
import { DansGenerationThread, type DansGenerationTurn } from "./components/dans-generation-thread";
import { CHAT_RECOMMENDATIONS, WORK_RECOMMENDATIONS } from "./composables/_dans";
import styles from "./styles/dans.module.css";

function creationMediaMode(kind: string | undefined): "audio" | "image" | "video" | null {
    if (kind === "image" || kind === "video") {
        return kind;
    }
    if (kind === "podcast") {
        return "audio";
    }

    return null;
}

// 对话与工作模式共用同一条提交链路：先建会话，再上传素材并启动运行。
export function DansView() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const [prefill, setPrefill] = useState<DansComposerPrefill | null>(() => readDansComposerPrefill());
    const [variant, setVariant] = useState<AiChatComposerVariant>(() => (prefill ? "work" : "chat"));
    const [prompt, setPrompt] = useState(() => prefill?.prompt ?? "");
    const [project, setProject] = useState<ConversationProject | null>(null);
    const [generationTurns, setGenerationTurns] = useState<DansGenerationTurn[]>([]);
    const threadRef = useRef<HTMLDivElement>(null);
    const turnSequenceRef = useRef(0);
    const title = variant === "work" ? "DANS 工作，让 AI 帮你干活" : "有什么我能帮你的吗？";
    const recommendations = variant === "work" ? WORK_RECOMMENDATIONS : CHAT_RECOMMENDATIONS;
    const hasTurns = generationTurns.length > 0;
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
        const thread = threadRef.current;

        if (thread) {
            thread.scrollTop = thread.scrollHeight;
        }
    }, [generationTurns.length]);

    const appendGenerationTurn = (
        request: AiChatComposerRequest,
        mediaMode: "audio" | "image" | "video",
        taskId: string,
    ) => {
        const capsule = request.capsule;

        if (!capsule) {
            return;
        }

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

    const startGeneration = async (
        request: AiChatComposerRequest,
        mediaMode: "audio" | "image" | "video",
        capsuleKind: string,
    ) => {
        try {
            await createConversationSession(conversationTitleFromPrompt(request.prompt), request.projectId);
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

            const modelChoice = resolveCreationModel(
                creationModelsForFeature(catalog, capsuleKind as "image" | "video" | "podcast"),
                request.params,
            );
            const model = modelChoice?.model;

            if (!model?.id) {
                throw new Error("未找到可用的生成模型，请刷新后重试。");
            }

            const hasInput = request.files.length > 0;
            const toolMode = mediaMode === "video" ? (hasInput ? "reference" : "text") : "default";
            const operation = resolveCreationOperation(mode, toolMode, hasInput, model.supportedModes);

            if (!operation) {
                throw new Error("当前生成方式不在模型的可用操作范围内。");
            }

            const parameterKeys = (model.params ?? []).flatMap((parameter) =>
                typeof parameter.key === "string" ? [parameter.key] : [],
            );
            const defaults = creationModelDefaultSettings(model, mediaMode === "audio" ? "podcast" : mediaMode);
            const duration = Number.parseInt(request.params.duration ?? "", 10);
            const task = await startCreationGeneration({
                files: request.files,
                mediaMode,
                modelId: model.id,
                operation,
                prompt: request.prompt,
                settings: creationSettings({
                    audioEnabled: request.params.audio ?? (typeof defaults.audio === "boolean" ? defaults.audio : true),
                    audioSettings: {
                        backgroundPrompt: undefined,
                        language: undefined,
                        speed: typeof defaults.rate === "number" ? defaults.rate : 1,
                        voiceId: request.params.voice,
                        volume: typeof defaults.volume === "number" ? defaults.volume : 50,
                    },
                    mediaMode,
                    multiCamera: false,
                    operation,
                    parameterKeys,
                    provider: model.provider,
                    quantity:
                        request.params.quantity ?? (typeof defaults.quantity === "number" ? defaults.quantity : 1),
                    settings: {
                        background:
                            request.params.background ??
                            (typeof defaults.background === "string" ? defaults.background : ""),
                        duration:
                            Number.isFinite(duration) && duration > 0
                                ? duration
                                : typeof defaults.duration === "number"
                                  ? defaults.duration
                                  : 0,
                        previewMode:
                            request.params.previewMode ??
                            (typeof defaults.previewMode === "boolean" ? defaults.previewMode : false),
                        ratio: request.params.ratio ?? (typeof defaults.ratio === "string" ? defaults.ratio : ""),
                        resolution:
                            request.params.resolution ??
                            (typeof defaults.resolution === "string" ? defaults.resolution : ""),
                        size: request.params.size,
                    },
                }),
            });

            if (!task.id) {
                throw new Error("生成任务响应缺少任务标识。");
            }

            appendGenerationTurn(request, mediaMode, task.id);
            void queryClient.invalidateQueries({ queryKey: CREATION_TASKS_QUERY_KEY });
            MessagePlugin.success("生成任务已提交。");
        } catch (error) {
            MessagePlugin.error(consoleErrorMessage(error, error instanceof Error ? error.message : "生成失败。"));
            throw error;
        }
    };

    const handleSubmit = async (request: AiChatComposerRequest) => {
        const mediaMode = creationMediaMode(request.capsule?.kind);

        if (mediaMode && request.capsule) {
            await startGeneration(request, mediaMode, request.capsule.kind);
            return;
        }

        if (request.capsule) {
            throw new Error("当前输入框仅支持图片、视频和音频生成。");
        }

        try {
            const session = await createConversationSession(
                conversationTitleFromPrompt(request.prompt),
                request.projectId,
            );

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
                            <button className={styles.clearButton} onClick={() => setGenerationTurns([])} type="button">
                                <Trash2 size={14} strokeWidth={1.8} />
                                清空记录
                            </button>
                        </div>
                        <DansGenerationThread turns={generationTurns} />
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
