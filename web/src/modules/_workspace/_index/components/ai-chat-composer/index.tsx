"use client";

import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { type TdChatSenderParams } from "@tdesign-react/chat";
import { MessagePlugin, Tag } from "tdesign-react";

import { useSpeechRecognition } from "@/hooks/ai/use-speech-recognition";
import { useClickOutside } from "@/hooks/ui/use-click-outside";
import { listAiCapabilities } from "@/modules/_workspace/_console/modules/dans/composables/_dans";
import { AI_CAPABILITIES_KEY } from "@/modules/_workspace/_console/modules/dans/composables/_query-keys";

import type { ConversationProject } from "../../composables/_conversation";
import { CREATION_CATALOG_QUERY_KEY, getCreationCatalog } from "../../modules/create/composables/_generation";
import styles from "../../styles/ai-chat-composer.module.css";
import { ChatSenderWithSlots } from "../chat-sender-with-slots";
import { ChatInputAddPanel } from "./chat-input-add-panel";
import {
    AI_CHAT_CATALOG_QUERY_KEY,
    chatModelChoices,
    creationModeForFeature,
    creationModelsForFeature,
    defaultCreationFeatureParams,
    defaultReasoningChoice,
    getAiChatCatalog,
    normalizeCreationFeatureParams,
    reasoningChoices,
    resolveCreationModel,
    usesChatModel,
} from "./chat-input-catalog";
import { ChatInputProjectPanel } from "./chat-input-project-panel";
import { ChatInputSelectionChips } from "./chat-input-selection-chips";
import { ChatInputSkillPanel } from "./chat-input-skill-panel";
import { ChatInputToolbar } from "./chat-input-toolbar";
import {
    AI_CHAT_FEATURE_PLACEHOLDERS,
    AI_CHAT_TOOL_FEATURE,
    AI_CHAT_TOOL_LABELS,
    AI_CHAT_TOOL_PLACEHOLDERS,
    type AiChatComposerCapsule,
    type AiChatComposerFeatureParams,
    type AiChatComposerPanel,
    type AiChatComposerRequest,
    type AiChatComposerSkill,
    type AiChatComposerTool,
    type AiChatComposerVariant,
    featureKindForTool,
} from "./chat-input-types";

// 语音转写沿用当前输入，缺少分隔符时补一个空格。
function mergeVoiceText(base: string, spoken: string): string {
    if (!spoken) {
        return base;
    }
    if (!base) {
        return spoken;
    }

    return /\s$/.test(base) ? `${base}${spoken}` : `${base} ${spoken}`;
}

// 浏览器语音错误码需要转成用户可操作的中文提示。
function voiceErrorMessage(error: string): string {
    if (error === "not-allowed" || error === "service-not-allowed") {
        return "麦克风权限被拒绝，请在浏览器设置中允许后重试。";
    }
    if (error === "no-speech") {
        return "没有检测到语音，请重试。";
    }
    if (error === "audio-capture") {
        return "未检测到可用的麦克风设备。";
    }
    if (error === "network") {
        return "语音识别服务连接失败，请检查网络。";
    }

    return `语音输入失败：${error}`;
}

type AiChatComposerProps = {
    disabled?: boolean;
    initialCapsule?: AiChatComposerCapsule | null;
    initialFeatureParams?: AiChatComposerFeatureParams;
    initialModelId?: string;
    onProjectChange?: (project: ConversationProject | null) => void;
    onStop?: () => Promise<void> | void;
    onSubmit: (request: AiChatComposerRequest) => Promise<void> | void;
    onInitialPrefillApplied?: () => void;
    onValueChange?: (value: string) => void;
    placeholder?: string;
    project?: ConversationProject | null;
    running?: boolean;
    submittingLabel?: string;
    value?: string;
    variant?: AiChatComposerVariant;
};

export function AiChatComposer({
    disabled = false,
    initialCapsule,
    initialFeatureParams,
    initialModelId,
    onProjectChange,
    onStop,
    onSubmit,
    onInitialPrefillApplied,
    onValueChange,
    placeholder,
    project: controlledProject,
    running = false,
    submittingLabel,
    value: controlledValue,
    variant = "chat",
}: AiChatComposerProps) {
    const [internalValue, setInternalValue] = useState("");
    const [files, setFiles] = useState<File[]>([]);
    const [submitting, setSubmitting] = useState(false);
    const [stopping, setStopping] = useState(false);
    const [activeTool, setActiveTool] = useState<AiChatComposerTool>("chat");
    const [capsule, setCapsule] = useState<AiChatComposerCapsule | null>(null);
    const [selections, setSelections] = useState<AiChatComposerCapsule[]>([]);
    const [featureParams, setFeatureParams] = useState<AiChatComposerFeatureParams>({});
    const [panel, setPanel] = useState<AiChatComposerPanel>(null);
    const [selectedChatModelId, setSelectedChatModelId] = useState<string>();
    const [internalProject, setInternalProject] = useState<ConversationProject | null>(null);
    const [reasoning, setReasoning] = useState<string>();

    const chatModelId = selectedChatModelId ?? initialModelId;

    const chatCatalogQuery = useQuery({
        queryFn: getAiChatCatalog,
        queryKey: AI_CHAT_CATALOG_QUERY_KEY,
        staleTime: 60_000,
    });
    const capabilitiesQuery = useQuery({
        queryFn: listAiCapabilities,
        queryKey: AI_CAPABILITIES_KEY,
        staleTime: 30_000,
    });
    const enabledCapabilities = useMemo(() => {
        const keys = new Set<string>();
        for (const capability of capabilitiesQuery.data ?? []) {
            if (capability.enabled) {
                keys.add(capability.key);
            }
        }

        return keys;
    }, [capabilitiesQuery.data]);
    const capabilitiesReady = !capabilitiesQuery.isPending && !capabilitiesQuery.isError;
    const visibleSelections = useMemo(
        () =>
            capabilitiesReady
                ? selections.filter((selection) =>
                      enabledCapabilities.has(creationModeForFeature(selection.kind) ?? "chat"),
                  )
                : selections,
        [capabilitiesReady, enabledCapabilities, selections],
    );
    const effectiveCapsule = useMemo(() => {
        if (!capsule || !capabilitiesReady) {
            return capsule;
        }

        const capability = creationModeForFeature(capsule.kind);

        return capability && !enabledCapabilities.has(capability) ? null : capsule;
    }, [capabilitiesReady, capsule, enabledCapabilities]);
    const effectiveActiveTool = !effectiveCapsule && featureKindForTool(activeTool) ? "chat" : activeTool;
    const creationMode = creationModeForFeature(effectiveCapsule?.kind);
    const creationCatalogQuery = useQuery({
        enabled: creationMode !== null,
        queryFn: getCreationCatalog,
        queryKey: CREATION_CATALOG_QUERY_KEY,
        staleTime: 60_000,
    });
    const chatModels = useMemo(() => chatModelChoices(chatCatalogQuery.data), [chatCatalogQuery.data]);
    const creationModels = useMemo(
        () => creationModelsForFeature(creationCatalogQuery.data, effectiveCapsule?.kind),
        [effectiveCapsule?.kind, creationCatalogQuery.data],
    );
    const selectedChatModel =
        chatModels.find((model) => model.id === chatModelId) ??
        chatModels.find((model) => model.default) ??
        chatModels[0] ??
        null;
    const selectedCreationModel = useMemo(
        () => resolveCreationModel(creationModels, featureParams),
        [creationModels, featureParams],
    );
    const currentReasoningOptions = useMemo(
        () => reasoningChoices(selectedChatModel, chatCatalogQuery.data?.reasoningLevels),
        [chatCatalogQuery.data?.reasoningLevels, selectedChatModel],
    );
    const activeReasoning = selectedChatModel?.supportsReasoning
        ? currentReasoningOptions.some((option) => option.value === reasoning)
            ? reasoning
            : defaultReasoningChoice(currentReasoningOptions)
        : undefined;
    const normalizedFeatureParams = useMemo(
        () =>
            effectiveCapsule && creationMode && creationModels.length > 0
                ? normalizeCreationFeatureParams(
                      effectiveCapsule.kind,
                      featureParams,
                      selectedCreationModel ?? creationModels[0],
                  )
                : {},
        [effectiveCapsule, creationMode, creationModels, featureParams, selectedCreationModel],
    );
    const senderRef = useRef<HTMLElement>(null);
    const selectionSequenceRef = useRef(0);
    const initialPrefillAppliedRef = useRef(false);
    const composerRef = useClickOutside<HTMLElement>(() => setPanel(null), panel === "skills");
    const fileInputRef = useRef<HTMLInputElement>(null);
    const voiceBaseRef = useRef("");
    const project = controlledProject === undefined ? internalProject : controlledProject;
    const value = controlledValue ?? internalValue;
    const speech = useSpeechRecognition();
    const updateValue = (nextValue: string) => {
        if (controlledValue === undefined) {
            setInternalValue(nextValue);
        }

        onValueChange?.(nextValue);
    };
    const updateProject = (nextProject: ConversationProject | null) => {
        if (controlledProject === undefined) {
            setInternalProject(nextProject);
        }

        onProjectChange?.(nextProject);
    };
    const updateValueRef = useRef(updateValue);
    const defaultPlaceholder =
        variant === "work" ? "发消息或创建任务... / 使用技能 @ 添加资料" : AI_CHAT_TOOL_PLACEHOLDERS.chat;
    const singleSelection = visibleSelections.length === 1 ? visibleSelections[0] : null;
    const resolvedPlaceholder =
        placeholder ??
        (visibleSelections.length > 1
            ? ""
            : singleSelection
              ? AI_CHAT_FEATURE_PLACEHOLDERS[singleSelection.kind]
              : panel
                ? "搜索..."
                : defaultPlaceholder);

    useEffect(() => {
        updateValueRef.current = updateValue;
    });

    useEffect(() => {
        if (initialPrefillAppliedRef.current || !initialCapsule) {
            return;
        }

        initialPrefillAppliedRef.current = true;
        const models = creationModelsForFeature(creationCatalogQuery.data, initialCapsule.kind);
        setCapsule(initialCapsule);
        setSelections([initialCapsule]);
        setActiveTool(AI_CHAT_TOOL_FEATURE[initialCapsule.kind] ?? "chat");
        setFeatureParams({
            ...defaultCreationFeatureParams(initialCapsule.kind, models[0] ?? null),
            ...initialFeatureParams,
        });
        onInitialPrefillApplied?.();
    }, [creationCatalogQuery.data, initialCapsule, initialFeatureParams, onInitialPrefillApplied]);

    useEffect(() => {
        if (!speech.listening && !speech.transcript && !speech.interimTranscript) {
            return;
        }

        updateValueRef.current(mergeVoiceText(voiceBaseRef.current, `${speech.transcript}${speech.interimTranscript}`));
    }, [speech.interimTranscript, speech.listening, speech.transcript]);

    useEffect(() => {
        if (!speech.error || speech.error === "aborted") {
            return;
        }

        void MessagePlugin.error(voiceErrorMessage(speech.error));
    }, [speech.error]);

    const focusInput = () => {
        requestAnimationFrame(() => senderRef.current?.focus());
    };

    const submit = async (promptValue: string) => {
        const prompt = promptValue.trim();

        if (!prompt || submitting || disabled || running) {
            return;
        }

        if (capabilitiesQuery.isPending) {
            void MessagePlugin.warning("能力状态正在加载，请稍后重试。");
            return;
        }
        if (capabilitiesQuery.isError) {
            void MessagePlugin.error("能力状态加载失败，无法发送请求。");
            return;
        }
        const requiredCapability = creationModeForFeature(capsule?.kind) ?? "chat";
        if (!enabledCapabilities.has(requiredCapability)) {
            void MessagePlugin.error("该能力已停用，前台相关模型不可用。");
            if (capsule) {
                setCapsule(null);
                setFeatureParams({});
                setActiveTool("chat");
                setSelections((current) =>
                    current.filter((selection) =>
                        enabledCapabilities.has(creationModeForFeature(selection.kind) ?? "chat"),
                    ),
                );
            }
            return;
        }

        const activeCapsule = effectiveCapsule;
        let normalizedParams = featureParams;
        let runChatModelId: string | undefined;
        let runReasoning: string | undefined;

        if (creationMode) {
            const models = creationModelsForFeature(creationCatalogQuery.data, activeCapsule?.kind);
            const model = resolveCreationModel(models, featureParams) ?? models[0] ?? null;

            if (!model) {
                if (creationCatalogQuery.isLoading) {
                    void MessagePlugin.warning("生成参数正在加载，请稍后重试。");
                } else if (creationCatalogQuery.isError) {
                    void MessagePlugin.warning("生成参数目录加载失败，请重试。");
                } else {
                    void MessagePlugin.warning(
                        creationMode === "audio"
                            ? "暂无可用音频生成模型，请先在 AI 服务商中启用模型。"
                            : "暂无可用生成模型，请先在 AI 服务商中启用模型。",
                    );
                }

                return;
            }

            // 生成前收敛到模型最低保底档，避免空值或越界参数产生高扣费
            normalizedParams = normalizeCreationFeatureParams(activeCapsule?.kind ?? "image", featureParams, model);
        } else if (usesChatModel(activeCapsule?.kind)) {
            const model = selectedChatModel;

            if (!model) {
                if (chatCatalogQuery.isLoading) {
                    void MessagePlugin.warning("模型目录正在加载，请稍后重试。");
                } else if (chatCatalogQuery.isError) {
                    void MessagePlugin.warning("模型目录加载失败，请重试。");
                } else {
                    void MessagePlugin.warning("暂无可用对话模型，请先在 AI 服务商中启用模型。");
                }

                return;
            }

            normalizedParams = {
                ...featureParams,
                model: model.logicalName ?? model.id,
                modelId: model.id,
            };
            runChatModelId = model.id;
            runReasoning = activeReasoning;
        }

        setSubmitting(true);

        try {
            setFeatureParams(normalizedParams);
            await onSubmit({
                capsule: activeCapsule,
                files,
                modelId: runChatModelId,
                params: normalizedParams,
                projectId: project?.id,
                prompt,
                reasoning: runReasoning,
                skills: visibleSelections,
            });
            updateValue("");
            setFiles([]);
        } catch {
            return;
        } finally {
            setSubmitting(false);
        }
    };

    const handleSend = (event: CustomEvent<TdChatSenderParams>) => {
        void submit(event.detail.value);
    };

    const handleStop = async () => {
        if (!onStop || stopping) {
            return;
        }

        setStopping(true);
        try {
            await onStop();
        } catch (error) {
            void MessagePlugin.error(error instanceof Error ? error.message : "停止生成失败。");
        } finally {
            setStopping(false);
        }
    };

    const handleAddAction = () => {
        setPanel(null);
        fileInputRef.current?.click();
    };

    const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
        if (event.currentTarget.files?.length) {
            setFiles((current) => [...current, ...Array.from(event.currentTarget.files ?? [])]);
        }

        event.currentTarget.value = "";
    };

    const applyActiveFeature = (feature: AiChatComposerCapsule | null) => {
        if (feature) {
            const capability = creationModeForFeature(feature.kind);
            if (capability && capabilitiesReady && !enabledCapabilities.has(capability)) {
                void MessagePlugin.error("该能力已停用，前台相关模型不可用。");
                return;
            }
        }

        setCapsule(feature);
        const models = feature ? creationModelsForFeature(creationCatalogQuery.data, feature.kind) : [];
        setFeatureParams(feature ? defaultCreationFeatureParams(feature.kind, models[0] ?? null) : {});
        setActiveTool(feature ? (AI_CHAT_TOOL_FEATURE[feature.kind] ?? "chat") : "chat");
    };

    const applySelectionChange = (
        nextSelections: AiChatComposerCapsule[],
        activeSelection?: AiChatComposerCapsule | null,
    ) => {
        setSelections(nextSelections);
        if (activeSelection !== undefined) {
            applyActiveFeature(activeSelection);
        }
    };

    const clearComposerState = () => {
        applySelectionChange([], null);
        setPanel(null);
        focusInput();
    };

    const createSelection = (feature: AiChatComposerCapsule): AiChatComposerCapsule => {
        selectionSequenceRef.current += 1;

        return { ...feature, id: `${feature.id}-${selectionSequenceRef.current}` };
    };

    const removeSelection = (id: string) => {
        const nextSelections = selections.filter((selection) => selection.id !== id);
        applySelectionChange(nextSelections, capsule?.id === id ? (nextSelections.at(-1) ?? null) : undefined);
    };

    const appendSelection = (feature: AiChatComposerCapsule) => {
        const selection = createSelection(feature);
        applySelectionChange([...selections, selection], selection);
        focusInput();
    };

    const toggleFeature = (feature: AiChatComposerCapsule, closePanel = true) => {
        const selected = selections.some((selection) => selection.kind === feature.kind);
        const selection = createSelection(feature);
        const nextSelections = selected
            ? selections.filter((selection) => selection.kind !== feature.kind)
            : [...selections, selection];
        const nextActiveSelection = selected
            ? capsule?.kind === feature.kind
                ? (nextSelections.at(-1) ?? null)
                : undefined
            : selection;
        applySelectionChange(nextSelections, nextActiveSelection);
        if (closePanel) {
            setPanel(null);
            focusInput();
        }
    };

    const handleToolChange = (tool: AiChatComposerTool) => {
        if (tool === "chat") {
            clearComposerState();
            return;
        }

        if (tool === "project") {
            setActiveTool(panel === "project" ? "chat" : "project");
            setPanel(panel === "project" ? null : "project");
            focusInput();
            return;
        }

        const kind = featureKindForTool(tool);

        if (!kind) {
            return;
        }

        toggleFeature({
            id: tool,
            kind,
            label: AI_CHAT_TOOL_LABELS[tool],
        });
    };

    const handleSelectMenuItem = (item: AiChatComposerSkill) => {
        appendSelection({ id: item.id, kind: item.kind, label: item.label });
        setPanel(null);
    };

    const handleVoice = () => {
        if (!speech.supported) {
            void MessagePlugin.warning("当前浏览器不支持语音输入，请使用 Chrome 或 Edge。");
            return;
        }
        if (speech.listening) {
            speech.stop();
            return;
        }

        voiceBaseRef.current = value;
        speech.reset();
        speech.start();
    };

    const togglePanel = (nextPanel: Exclude<AiChatComposerPanel, null>) => {
        setPanel((currentPanel) => (currentPanel === nextPanel ? null : nextPanel));
    };
    const inlinePanel = variant === "work" && (panel === "skills" || panel === "project");
    const panelContent = panel ? (
        <>
            {panel === "skills" ? (
                <ChatInputSkillPanel
                    enabledCapabilities={enabledCapabilities}
                    onSelect={handleSelectMenuItem}
                    selectedKinds={visibleSelections.map((selection) => selection.kind)}
                />
            ) : panel === "add" ? (
                <ChatInputAddPanel onSelect={handleAddAction} />
            ) : (
                <ChatInputProjectPanel
                    activeProjectId={project?.id}
                    onClose={() => setPanel(null)}
                    onProjectCreated={updateProject}
                    onSelectProject={updateProject}
                />
            )}
        </>
    ) : null;
    const chatModelMenu = {
        error: chatCatalogQuery.isError,
        loading: chatCatalogQuery.isLoading,
        models: chatModels,
        onChange: setSelectedChatModelId,
        onOpen: () => {
            if (chatCatalogQuery.isStale) {
                void chatCatalogQuery.refetch();
            }
        },
        onReasoningChange: setReasoning,
        onRetry: () => {
            void chatCatalogQuery.refetch();
        },
        reasoning: activeReasoning,
        reasoningOptions: currentReasoningOptions,
        selectedModel: selectedChatModel,
    };
    const featureCatalog = {
        error: creationCatalogQuery.isError,
        loading: creationCatalogQuery.isLoading,
        models: creationModels,
        onRetry: () => {
            void creationCatalogQuery.refetch();
        },
    };
    const toolbar = (
        <ChatInputToolbar
            activeTool={effectiveActiveTool}
            capsule={effectiveCapsule}
            chatModelMenu={chatModelMenu}
            disabled={disabled}
            enabledCapabilities={enabledCapabilities}
            featureCatalog={featureCatalog}
            featureParams={normalizedFeatureParams}
            hasValue={value.trim().length > 0}
            onFeatureParamsChange={setFeatureParams}
            onSend={() => submit(value)}
            onStop={handleStop}
            onToggleAddPanel={() => togglePanel("add")}
            onToggleSkillsPanel={() => togglePanel("skills")}
            onToolChange={handleToolChange}
            onVoice={handleVoice}
            panel={panel}
            running={running}
            stopping={stopping}
            variant={variant}
            voiceListening={speech.listening}
        />
    );
    const statusLabel = running ? "Pudans AI 正在生成回复..." : submittingLabel;

    return (
        <section
            aria-busy={running || submitting}
            aria-label="AI 对话输入框"
            className={`${styles.composer} ${styles.theme}`}
            ref={composerRef}
            onKeyDown={(event) => {
                if (event.key === "Escape" && panel) {
                    event.preventDefault();
                    setPanel(null);
                }
            }}
        >
            <input
                accept="image/*,.pdf,.doc,.docx,.md,.ppt,.pptx,.txt,.xls,.xlsx"
                hidden
                multiple
                onChange={handleFileChange}
                ref={fileInputRef}
                type="file"
            />
            {statusLabel ? (
                <div className={styles.status} role="status">
                    {statusLabel}
                </div>
            ) : null}
            <div className={`${styles.surface} ${panel ? styles.surfaceActive : ""}`}>
                {inlinePanel ? <div className={styles.panelInline}>{panelContent}</div> : null}
                {files.length > 0 ? (
                    <div className={styles.attachmentList}>
                        {files.map((file, index) => (
                            <Tag
                                closable
                                key={`${file.name}-${index}`}
                                onClose={() =>
                                    setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))
                                }
                            >
                                {file.name}
                            </Tag>
                        ))}
                    </div>
                ) : null}
                <ChatSenderWithSlots
                    actions={false}
                    autosize={{ maxRows: 7, minRows: 1 }}
                    className={`${styles.sender} ${variant === "work" ? styles.senderWork : ""}`}
                    disabled={disabled || running}
                    footerPrefix={toolbar}
                    inputPrefix={
                        <div className={styles.inputPrefix}>
                            {visibleSelections.length > 0 || project ? (
                                <ChatInputSelectionChips
                                    onRemove={removeSelection}
                                    onRemoveProject={() => updateProject(null)}
                                    project={
                                        project ? { id: project.id, name: project.name?.trim() || "未命名项目" } : null
                                    }
                                    selections={visibleSelections}
                                />
                            ) : null}
                        </div>
                    }
                    loading={submitting}
                    onChange={(event) => updateValue(event.detail)}
                    onSend={handleSend}
                    placeholder={resolvedPlaceholder}
                    ref={senderRef}
                    value={value}
                />
            </div>
            {!inlinePanel && panelContent ? (
                <div className={`${styles.panelOverlay} ${panel === "project" ? styles.panelOverlayProject : ""}`}>
                    {panelContent}
                </div>
            ) : null}
        </section>
    );
}
