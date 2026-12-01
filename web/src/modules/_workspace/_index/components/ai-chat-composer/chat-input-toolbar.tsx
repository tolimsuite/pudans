"use client";

import {
    ArrowUp,
    Boxes,
    ChevronRight,
    FolderOpen,
    Image,
    MessageCircle,
    Mic,
    Plus,
    Square,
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
];

const WORK_ACTIONS: ReadonlyArray<{
    icon: React.ReactNode;
    label: string;
    value: "project" | "skills";
}> = [
    { icon: <FolderOpen size={17} strokeWidth={1.8} />, label: "项目", value: "project" },
    { icon: <Boxes size={17} strokeWidth={1.8} />, label: "技能", value: "skills" },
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
    onToggleSkillsPanel: () => void;
    onToolChange: (tool: AiChatComposerTool) => void;
    onVoice: () => void;
    panel: AiChatComposerPanel;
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
    onToggleSkillsPanel,
    onToolChange,
    onVoice,
    panel,
    running,
    stopping,
    variant,
    voiceListening,
}: ChatInputToolbarProps) {
    const showFeatureParams = capsule !== null && hasFeatureParams(capsule.kind);
    const actionLabel = running ? "停止生成" : hasValue ? "发送消息" : voiceListening ? "停止语音输入" : "语音输入";
    const dense = capsule?.kind === "image" || capsule?.kind === "video";

    return (
        <div className={`${styles.toolbar} ${dense ? styles.toolbarDense : ""}`}>
            <Button
                aria-expanded={panel === "add"}
                aria-label="添加文件"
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

                        return (
                            <Button
                                aria-expanded={action.value === "skills" ? panel === "skills" : undefined}
                                className={`${styles.workToolButton} ${skillsOpen ? styles.workToolButtonOpen : ""}`}
                                data-ai-chat-project-trigger={action.value === "project" ? "true" : undefined}
                                key={action.value}
                                onClick={() => {
                                    if (action.value === "skills") {
                                        onToggleSkillsPanel();
                                        return;
                                    }

                                    onToolChange("project");
                                }}
                                type="button"
                                variant="text"
                            >
                                {action.icon}
                                {action.label}
                                <ChevronRight className={styles.toolChevron} size={14} strokeWidth={1.8} />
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
                </div>
            )}

            <div className={styles.toolbarEnd}>
                {showFeatureParams && capsule ? (
                    <ChatInputFeatureParams
                        catalog={featureCatalog}
                        kind={capsule.kind}
                        onChange={onFeatureParamsChange}
                        params={featureParams}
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
                        className={`${styles.actionButton} ${voiceListening ? styles.actionButtonListening : ""}`}
                        disabled={disabled}
                        onClick={hasValue ? onSend : onVoice}
                        title={actionLabel}
                        type="button"
                        variant="text"
                    >
                        {hasValue ? (
                            <ArrowUp size={18} strokeWidth={2} />
                        ) : voiceListening ? (
                            <Square fill="currentColor" size={13} />
                        ) : (
                            <Mic size={18} strokeWidth={1.8} />
                        )}
                    </Button>
                )}
            </div>
        </div>
    );
}
