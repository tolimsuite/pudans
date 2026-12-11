"use client";

import { useEffect, useRef, useState } from "react";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers2, Trash2 } from "lucide-react";
import { MessagePlugin } from "tdesign-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import {
    DANS_AGENT_SESSIONS_KEY,
    DANS_AGENT_SESSION_SUMMARY_KEY,
} from "@/modules/_workspace/_console/modules/dans/composables/_query-keys";
import { INDEX_PAGE_KEYS, INDEX_VIEW_PARAM, indexPageHref } from "@/routes/(_workspace)/(_index)/paths";

import { AiChatComposer } from "../../components/ai-chat-composer";
import type {
    AiChatComposerFeatureKind,
    AiChatComposerRequest,
    AiChatComposerSkill,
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
    type Recommendation,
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
    const searchParams = useSearchParams();
    const queryClient = useQueryClient();
    const variant: AiChatComposerVariant = searchParams.get(INDEX_VIEW_PARAM) === "work" ? "work" : "chat";
    const [prompt, setPrompt] = useState("");
    const [focusRequest, setFocusRequest] = useState(0);
    const [project, setProject] = useState<ConversationProject | null>(null);
    const [recommendationSkill, setRecommendationSkill] = useState<AiChatComposerSkill | null>(null);
    const [composerNonce, setComposerNonce] = useState(0);
    const [generationTurns, setGenerationTurns] = useState<DansGenerationTurn[]>([]);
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
    // 技能推荐同时填充提示词并选中对应技能，普通推荐只填充文本。
    const recommendationSkillOf = (recommendation: Recommendation): AiChatComposerSkill | null => {
        if (!recommendation.skillId || !recommendation.skillKind || !recommendation.skillLabel) {
            return null;
        }

        return {
            id: recommendation.skillId,
            kind: recommendation.skillKind,
            label: recommendation.skillLabel,
            skillId: recommendation.skillKind === "skill" ? recommendation.skillId : undefined,
        };
    };
    const fillRecommendation = (recommendation: Recommendation) => {
        setPrompt(recommendation.prompt);
        setRecommendationSkill(recommendationSkillOf(recommendation));
        setComposerNonce((current) => current + 1);
        setFocusRequest((current) => current + 1);
    };
    const hasTurns = generationTurns.length > 0;
    const selectVariant = (nextVariant: AiChatComposerVariant) => {
        if (nextVariant === variant) {
            return;
        }

        setPrompt("");
        setRecommendationSkill(null);
        router.replace(indexPageHref(INDEX_PAGE_KEYS.dans, [], undefined, undefined, nextVariant));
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
            router.replace(indexPageHref(INDEX_PAGE_KEYS.dans, [], undefined, session.id, variant));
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

    // 文档结果写入会话记录，刷新后仍可在该会话里回看与下载。
    const generateDocument = async (request: AiChatComposerRequest) => {
        try {
            const session = await createConversationSession(
                conversationTitleFromPrompt(request.prompt),
                request.projectId,
                request.modelId,
            );

            await refreshConversationLists();
            const document = await generateDansDocument({
                modelId: request.modelId,
                prompt: request.prompt,
                sessionId: session.id,
            });

            await refreshConversationLists();
            router.replace(indexPageHref(INDEX_PAGE_KEYS.dans, [], undefined, session.id, variant));
            MessagePlugin.success(`文档已生成：${document.name}`);
        } catch (error) {
            MessagePlugin.error(consoleErrorMessage(error, "文档生成失败，请稍后重试。"));
            throw error;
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

        try {
            const session = await createConversationSession(
                conversationTitleFromPrompt(request.prompt),
                request.projectId,
                request.modelId,
            );

            await refreshConversationLists();

            const assetIds = request.files.length > 0 ? await uploadConversationAssets(request.files) : [];
            const run = await startConversationRun({
                answerMode: variant,
                assetIds,
                content: request.prompt,
                maxOutputTokens: CONVERSATION_DEFAULT_MAX_OUTPUT_TOKENS,
                modelId: request.modelId,
                reasoning: request.reasoning,
                sessionId: session.id,
                skillId: request.skillId,
                temperature: CONVERSATION_DEFAULT_TEMPERATURE,
                toolIds: request.toolIds,
            });

            setPrompt("");
            router.push(indexPageHref(INDEX_PAGE_KEYS.conversation, [session.id], run.id, undefined, variant));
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
                                    onClick={() => fillRecommendation(recommendation)}
                                    type="button"
                                >
                                    <Layers2 className={styles.recommendationIcon} size={16} strokeWidth={1.8} />
                                    {recommendation.skillLabel ? (
                                        <span className={styles.recommendationSkill}>{recommendation.skillLabel}</span>
                                    ) : null}
                                    {recommendation.title ? (
                                        <span className={styles.recommendationTitle}>{recommendation.title}</span>
                                    ) : null}
                                    <span className={styles.recommendationText}>{recommendation.prompt}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                ) : null}

                <div className={styles.composerSlot}>
                    <AiChatComposer
                        focusRequest={focusRequest}
                        initialSkill={recommendationSkill}
                        key={`${variant}-${composerNonce}`}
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
