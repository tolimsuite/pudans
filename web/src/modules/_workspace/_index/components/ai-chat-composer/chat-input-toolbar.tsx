"use client";

import {
    ArrowUp,
    AudioLines,
    Boxes,
    ChevronRight,
    ChevronsRight,
    FolderOpen,
    Image,
    MessageCircle,
    Mic,
    Monitor,
    Plug,
    Plus,
    Presentation,
    Square,
    SquarePen,
    SquarePlay,
} from "lucide-react";
import { Button } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";
import {
    ChatInputFeatureParams,
    type ChatInputFeatureParamsCatalog,
    hasFeatureParams,
} from "./chat-input-feature-params";
import { ChatInputModeMenu } from "./chat-input-mode-menu";
import { ChatInputModelMenu, type ChatInputModelMenuProps } from "./chat-input-model-menu";
import type {
    AiChatComposerCapsule,
    AiChatComposerFeatureParams,
    AiChatComposerMode,
    AiChatComposerPanel,
    AiChatComposerTool,
    AiChatComposerVariant,
} from "./chat-input-types";

const TOOL_OPTIONS: ReadonlyArray<{
    icon: React.ReactNode;
    label: string;
    submenu?: boolean;
    value: AiChatComposerTool;
}> = [
    { icon: <MessageCircle size={16} strokeWidth={1.8} />, label: "对话", value: "chat" },
    { icon: <FolderOpen size={16} strokeWidth={1.8} />, label: "项目", submenu: true, value: "project" },
    { icon: <SquarePlay size={16} strokeWidth={1.8} />, label: "视频生成", value: "video" },
    { icon: <Image size={16} strokeWidth={1.8} />, label: "图片生成", value: "image" },
    { icon: <Presentation size={16} strokeWidth={1.8} />, label: "PPT 生成", value: "ppt" },
    { icon: <SquarePen size={16} strokeWidth={1.8} />, label: "帮我写作", value: "writing" },
    { icon: <AudioLines size={16} strokeWidth={1.8} />, label: "录音转写", value: "transcription" },
];

const WORK_ACTIONS: ReadonlyArray<{
    icon: React.ReactNode;
    label: string;
    value: "cloud-computer" | "plugin" | "project" | "skills";
}> = [
    { icon: <Monitor size={17} strokeWidth={1.8} />, label: "云电脑", value: "cloud-computer" },
    { icon: <FolderOpen size={17} strokeWidth={1.8} />, label: "项目", value: "project" },
    { icon: <Boxes size={17} strokeWidth={1.8} />, label: "技能", value: "skills" },
    { icon: <Plug size={17} strokeWidth={1.8} />, label: "插件", value: "plugin" },
];

type ChatInputToolbarProps = {
    activeTool: AiChatComposerTool;
    capsule: AiChatComposerCapsule | null;
    chatModelMenu: ChatInputModelMenuProps;
    disabled: boolean;
    featureCatalog: ChatInputFeatureParamsCatalog;
    featureParams: AiChatComposerFeatureParams;
    hasValue: boolean;
    mode: AiChatComposerMode;
    onFeatureParamsChange: (next: AiChatComposerFeatureParams) => void;
    onModeChange: (mode: AiChatComposerMode) => void;
    onSend: () => void;
    onStop: () => void;
    onToggleAddPanel: () => void;
    onTogglePluginsPanel: () => void;
    onToggleRecording: () => void;
    onToggleSkillsPanel: () => void;
    onToolChange: (tool: AiChatComposerTool) => void;
    onUnavailableAction: (label: string) => void;
    onVoice: () => void;
    panel: AiChatComposerPanel;
    recordingSeconds: number | null;
    running: boolean;
    stopping: boolean;
    variant: AiChatComposerVariant;
    voiceListening: boolean;
};

export function ChatInputToolbar({
    activeTool,
    capsule,
    chatModelMenu,
    disabled,
    featureCatalog,
    featureParams,
    hasValue,
    mode,
    onFeatureParamsChange,
    onModeChange,
    onSend,
    onStop,
    onToggleAddPanel,
    onTogglePluginsPanel,
    onToggleRecording,
    onToggleSkillsPanel,
    onToolChange,
    onUnavailableAction,
    onVoice,
    panel,
    recordingSeconds,
    running,
    stopping,
    variant,
    voiceListening,
}: ChatInputToolbarProps) {
    const transcriptionRecording = capsule?.kind === "transcription" && recordingSeconds !== null;
    const showFeatureParams = capsule !== null && hasFeatureParams(capsule.kind);
    const actionLabel = running
        ? "停止生成"
        : hasValue
          ? "发送消息"
          : transcriptionRecording
            ? "停止模拟录音"
            : capsule?.kind === "transcription"
              ? "开始模拟录音"
              : voiceListening
                ? "停止语音输入"
                : "语音输入";
    const dense = capsule?.kind === "image" || capsule?.kind === "video";
    return (
        <div className={`${styles.toolbar} ${dense ? styles.toolbarDense : ""}`}>
            <Button
                aria-expanded={panel === "add"}
                aria-label="添加文件或选择工具"
                className={`${styles.addButton} ${panel === "add" ? styles.addButtonActive : ""}`}
                onClick={onToggleAddPanel}
                type="button"
                variant="text"
            >
                <Plus size={20} strokeWidth={1.8} />
            </Button>

            <span aria-hidden className={styles.toolbarDivider} />

            {variant === "work" ? (
                <div className={styles.workToolbarMain}>
                    {WORK_ACTIONS.map((action) => {
                        const skillsOpen = action.value === "skills" && panel === "skills";
                        const pluginsOpen = action.value === "plugin" && panel === "plugins";

                        return (
                            <Button
                                aria-expanded={
                                    action.value === "skills"
                                        ? panel === "skills"
                                        : action.value === "plugin"
                                          ? panel === "plugins"
                                          : undefined
                                }
                                className={`${styles.workToolButton} ${
                                    action.value === "cloud-computer" ? styles.workToolButtonActive : ""
                                } ${skillsOpen || pluginsOpen ? styles.workToolButtonOpen : ""}`}
                                data-ai-chat-project-trigger={action.value === "project" ? "true" : undefined}
                                key={action.value}
                                onClick={() => {
                                    if (action.value === "skills") {
                                        onToggleSkillsPanel();
                                        return;
                                    }
                                    if (action.value === "plugin") {
                                        onTogglePluginsPanel();
                                        return;
                                    }
                                    if (action.value === "project") {
                                        onToolChange("project");
                                        return;
                                    }

                                    onUnavailableAction(action.label);
                                }}
                                type="button"
                                variant="text"
                            >
                                {action.icon}
                                {action.label}
                                {action.value !== "cloud-computer" ? (
                                    <ChevronRight className={styles.toolChevron} size={14} strokeWidth={1.8} />
                                ) : null}
                            </Button>
                        );
                    })}
                </div>
            ) : (
                <div className={styles.toolbarMain}>
                    {TOOL_OPTIONS.map((tool) => (
                        <Button
                            aria-pressed={activeTool === tool.value}
                            className={`${styles.toolButton} ${activeTool === tool.value ? styles.toolButtonActive : ""}`}
                            data-ai-chat-project-trigger={tool.value === "project" ? "true" : undefined}
                            key={tool.value}
                            onClick={() => onToolChange(tool.value)}
                            type="button"
                            variant="text"
                        >
                            {tool.icon}
                            {tool.label}
                            {tool.submenu ? (
                                <ChevronRight className={styles.toolChevron} size={14} strokeWidth={1.8} />
                            ) : null}
                        </Button>
                    ))}

                    <Button
                        aria-expanded={panel === "skills"}
                        aria-label="更多技能"
                        className={`${styles.moreButton} ${panel === "skills" ? styles.moreButtonActive : ""}`}
                        onClick={onToggleSkillsPanel}
                        type="button"
                        variant="text"
                    >
                        <ChevronsRight size={16} strokeWidth={1.8} />
                        更多技能
                    </Button>
                </div>
            )}

            <div className={styles.toolbarEnd}>
                {showFeatureParams && capsule ? (
                    <ChatInputFeatureParams
                        catalog={featureCatalog}
                        kind={capsule.kind}
                        onChange={onFeatureParamsChange}
                        onToggleRecording={onToggleRecording}
                        params={featureParams}
                        recordingSeconds={recordingSeconds}
                    />
                ) : (
                    <>
                        <ChatInputModelMenu {...chatModelMenu} />
                        {variant === "chat" && capsule === null ? (
                            <ChatInputModeMenu onChange={onModeChange} value={mode} />
                        ) : null}
                    </>
                )}
                {running ? (
                    <Button
                        aria-label={actionLabel}
                        className={`${styles.actionButton} ${styles.stopButton}`}
                        disabled={!onStop}
                        loading={stopping}
                        onClick={onStop}
                        title={actionLabel}
                        type="button"
                        variant="text"
                    >
                        {stopping ? undefined : <Square fill="currentColor" size={14} />}
                    </Button>
                ) : (
                    <Button
                        aria-label={actionLabel}
                        className={`${styles.actionButton} ${
                            voiceListening || transcriptionRecording ? styles.actionButtonListening : ""
                        }`}
                        disabled={disabled}
                        onClick={hasValue ? onSend : capsule?.kind === "transcription" ? onToggleRecording : onVoice}
                        title={actionLabel}
                        type="button"
                        variant="text"
                    >
                        {hasValue ? (
                            <ArrowUp size={18} strokeWidth={2} />
                        ) : voiceListening ? (
                            <Square fill="currentColor" size={13} />
                        ) : transcriptionRecording ? (
                            <span className={styles.recordingMic}>
                                <Mic size={17} strokeWidth={2} />
                            </span>
                        ) : (
                            <Mic size={18} strokeWidth={1.8} />
                        )}
                    </Button>
                )}
            </div>
        </div>
    );
}
