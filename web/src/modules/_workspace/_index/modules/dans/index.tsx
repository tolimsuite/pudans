"use client";

import { useEffect, useRef, useState } from "react";

import Image from "next/image";
import { useRouter } from "next/navigation";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Layers2, Trash2 } from "lucide-react";
import { Button, MessagePlugin } from "tdesign-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatBytes } from "@/modules/_workspace/_console/composables/_format";
import { getWorkspaceAssetDownloadUrl } from "@/modules/_workspace/_index/composables/_workspace-assets";
import {
    DANS_AGENT_SESSIONS_KEY,
    DANS_AGENT_SESSION_SUMMARY_KEY,
} from "@/modules/_workspace/_console/modules/dans/composables/_query-keys";
import { INDEX_PAGE_KEYS, indexPageHref } from "@/routes/(_workspace)/(_index)/paths";

import { AiChatComposer } from "../../components/ai-chat-composer";
import type {
    AiChatComposerFeatureKind,
    AiChatComposerRequest,
    AiChatComposerVariant,
} from "../../components/ai-chat-composer/chat-input-types";
import { conversationTitleFromPrompt } from "../../components/conversation/conversation-utils";
import {
    CONVERSATION_DEFAULT_MAX_OUTPUT_TOKENS,
    CONVERSATION_DEFAULT_TEMPERATURE,
    CONVERSATION_PROJECTS_QUERY_KEY,
    CONVERSATION_SESSIONS_QUERY_KEY,
    CONVERSATION_SUMMARY_QUERY_KEY,
    type ConversationProject,
    createConversationSession,
    startConversationRun,
    uploadConversationAssets,
} from "../../composables/_conversation";
import { startComposerGeneration } from "../../composables/_creation-generation";
import { CREATION_TASKS_QUERY_KEY } from "../create/composables/_generation";
import { DansGenerationThread, type DansGenerationTurn } from "./components/dans-generation-thread";
import {
    FALLBACK_RECOMMENDATIONS,
    type GeneratedDocument,
    generateDansDocument,
    getDansRecommendations,
} from "./composables/_dans";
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
    const [variant, setVariant] = useState<AiChatComposerVariant>("chat");
    const [prompt, setPrompt] = useState("");
    const [focusRequest, setFocusRequest] = useState(0);
    const [project, setProject] = useState<ConversationProject | null>(null);
    const [generationTurns, setGenerationTurns] = useState<DansGenerationTurn[]>([]);
    const [documents, setDocuments] = useState<GeneratedDocument[]>([]);
    const threadRef = useRef<HTMLDivElement>(null);
    const turnSequenceRef = useRef(0);
    const title = variant === "work" ? "DANS 工作，让 AI 帮你干活" : "有什么我能帮你的吗？";
    const recommendationsQuery = useQuery({
        queryFn: () => getDansRecommendations(variant),
        queryKey: ["index", "dans", "recommendations", variant],
        staleTime: 0,
    });
    const recommendations = recommendationsQuery.data?.length
        ? recommendationsQuery.data
        : recommendationsQuery.isError
          ? FALLBACK_RECOMMENDATIONS
          : [];
    const fillRecommendation = (recommendationPrompt: string) => {
        setPrompt(recommendationPrompt);
        setFocusRequest((current) => current + 1);
    };
    const hasTurns = generationTurns.length > 0;
    const selectVariant = (nextVariant: AiChatComposerVariant) => {
        if (nextVariant === variant) {
            return;
        }

        setVariant(nextVariant);
        setPrompt("");
    };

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
            queryClient.invalidateQueries({ queryKey: DANS_AGENT_SESSIONS_KEY }),
            queryClient.invalidateQueries({ queryKey: DANS_AGENT_SESSION_SUMMARY_KEY }),
        ]);
    };

    const startGeneration = async (
        request: AiChatComposerRequest,
        mediaMode: "audio" | "image" | "video",
        capsuleKind: AiChatComposerFeatureKind,
    ) => {
        try {
            const session = await createConversationSession(
                conversationTitleFromPrompt(request.prompt),
                request.projectId,
            );
            router.replace(indexPageHref(INDEX_PAGE_KEYS.dans, [], undefined, session.id));
            await refreshConversationLists();
            const task = await startComposerGeneration(queryClient, session.id, request, mediaMode, capsuleKind);

            appendGenerationTurn(request, mediaMode, task.id);
            void queryClient.invalidateQueries({ queryKey: CREATION_TASKS_QUERY_KEY });
            MessagePlugin.success("生成任务已提交。");
        } catch (error) {
            MessagePlugin.error(consoleErrorMessage(error, error instanceof Error ? error.message : "生成失败。"));
            throw error;
        }
    };

    const generateDocument = async (request: AiChatComposerRequest) => {
        try {
            const document = await generateDansDocument({
                modelId: request.modelId,
                prompt: request.prompt,
            });

            setDocuments((current) => [document, ...current]);
            MessagePlugin.success(`文档已生成：${document.name}`);
        } catch (error) {
            MessagePlugin.error(consoleErrorMessage(error, "文档生成失败，请稍后重试。"));
            throw error;
        }
    };

    const downloadDocument = async (document: GeneratedDocument) => {
        try {
            const url = await getWorkspaceAssetDownloadUrl(document.storageFileId);

            window.open(url, "_blank", "noopener");
        } catch (error) {
            MessagePlugin.error(consoleErrorMessage(error, "文档下载失败，请稍后重试。"));
        }
    };

    const handleSubmit = async (request: AiChatComposerRequest) => {
        if (request.capsule?.kind === "document") {
            await generateDocument(request);
            return;
        }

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
                request.modelId,
            );

            await refreshConversationLists();

            const assetIds = request.files.length > 0 ? await uploadConversationAssets(request.files) : [];
            const run = await startConversationRun({
                assetIds,
                content: request.prompt,
                maxOutputTokens: CONVERSATION_DEFAULT_MAX_OUTPUT_TOKENS,
                modelId: request.modelId,
                reasoning: request.reasoning,
                sessionId: session.id,
                temperature: CONVERSATION_DEFAULT_TEMPERATURE,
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
                        {title}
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
                ) : recommendations.length > 0 ? (
                    <div className={styles.recommendations}>
                        <span className={styles.recommendationLabel}>为你推荐</span>
                        <div className={styles.recommendationList}>
                            {recommendations.map((recommendation) => (
                                <button
                                    className={styles.recommendation}
                                    key={recommendation.prompt}
                                    onClick={() => fillRecommendation(recommendation.prompt)}
                                    type="button"
                                >
                                    <Layers2 className={styles.recommendationIcon} size={16} strokeWidth={1.8} />
                                    {recommendation.title ? (
                                        <span className={styles.recommendationTitle}>{recommendation.title}</span>
                                    ) : null}
                                    <span className={styles.recommendationText}>{recommendation.prompt}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                ) : null}

                {documents.length > 0 ? (
                    <div className="flex w-full flex-col gap-2" data-testid="dans-documents">
                        {documents.map((document) => (
                            <div
                                className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-[var(--td-component-stroke)] bg-[var(--td-bg-color-container)] px-3 py-2"
                                key={document.assetId}
                            >
                                <span className="inline-flex min-w-0 items-center gap-2 text-sm">
                                    <FileText className="shrink-0" size={16} strokeWidth={1.8} />
                                    <span className="truncate">{document.name}</span>
                                    <span className="shrink-0 text-xs text-[var(--td-text-color-placeholder)]">
                                        {formatBytes(document.size)}
                                    </span>
                                </span>
                                <Button
                                    onClick={() => void downloadDocument(document)}
                                    size="small"
                                    theme="primary"
                                    variant="text"
                                >
                                    下载
                                </Button>
                            </div>
                        ))}
                    </div>
                ) : null}

                <div className={styles.composerSlot}>
                    <AiChatComposer
                        focusRequest={focusRequest}
                        key={variant}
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
