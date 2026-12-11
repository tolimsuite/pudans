"use client";

import {
    ArrowUp,
    AudioLines,
    Boxes,
    ChevronRight,
    FolderOpen,
    Globe,
    Image,
    Lightbulb,
    MessageCircle,
    Mic,
    Plug,
    Plus,
    Square,
    SquarePlay,
} from "lucide-react";
import { Button, Popup } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";
import {
    ChatInputFeatureParams,
    type ChatInputFeatureParamsCatalog,
    hasFeatureParams,
} from "./chat-input-feature-params";
import { ChatInputModelMenu, type ChatInputModelMenuProps } from "./chat-input-model-menu";
import { ChatInputToolbarToggle } from "./chat-input-toolbar-toggle";
import type {
    AiChatComposerCapsule,
    AiChatComposerFeatureParams,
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
    { icon: <AudioLines size={16} strokeWidth={1.8} />, label: "音频生成", value: "audio" },
];

const WORK_ACTIONS: ReadonlyArray<{
    icon: React.ReactNode;
    label: string;
    value: "plugins" | "project";
}> = [
    { icon: <FolderOpen size={17} strokeWidth={1.8} />, label: "项目", value: "project" },
    { icon: <Plug size={17} strokeWidth={1.8} />, label: "插件", value: "plugins" },
];

type ChatInputToolbarProps = {
    activeTool: AiChatComposerTool;
    capsule: AiChatComposerCapsule | null;
    chatModelMenu: ChatInputModelMenuProps;
    disabled: boolean;
    enabledCapabilities: ReadonlySet<string>;
    featureCatalog: ChatInputFeatureParamsCatalog;
    featureParams: AiChatComposerFeatureParams;
    hasValue: boolean;
    onFeatureParamsChange: (next: AiChatComposerFeatureParams) => void;
    onSend: () => void;
    onSkillPanelOpenChange: (open: boolean) => void;
    onStop: () => void;
    onToggleAddPanel: () => void;
    onTogglePluginsPanel: () => void;
    onToggleThinking: () => void;
    onToggleWebSearch: () => void;
    onToolChange: (tool: AiChatComposerTool) => void;
    onVoice: () => void;
    panel: AiChatComposerPanel;
    running: boolean;
    skillPanel: React.ReactNode;
    skillPanelOpen: boolean;
    stopping: boolean;
    thinkingAvailable: boolean;
    thinkingEnabled: boolean;
    variant: AiChatComposerVariant;
    voiceListening: boolean;
    webSearchAvailable: boolean;
    webSearchEnabled: boolean;
};

export function ChatInputToolbar({
    activeTool,
    capsule,
    chatModelMenu,
    disabled,
    enabledCapabilities,
    featureCatalog,
    featureParams,
    hasValue,
    onFeatureParamsChange,
    onSend,
    onSkillPanelOpenChange,
    onStop,
    onToggleAddPanel,
    onTogglePluginsPanel,
    onToggleThinking,
    onToggleWebSearch,
    onToolChange,
    onVoice,
    panel,
    running,
    skillPanel,
    skillPanelOpen,
    stopping,
    thinkingAvailable,
    thinkingEnabled,
    variant,
    voiceListening,
    webSearchAvailable,
    webSearchEnabled,
}: ChatInputToolbarProps) {
    const showFeatureParams = capsule !== null && hasFeatureParams(capsule.kind);
    const actionLabel = running ? "停止生成" : hasValue ? "发送消息" : voiceListening ? "停止语音输入" : "语音输入";
    const dense = capsule?.kind === "image" || capsule?.kind === "podcast" || capsule?.kind === "video";
    const visibleTools = TOOL_OPTIONS.filter(
        (tool) => tool.value === "chat" || tool.value === "project" || enabledCapabilities.has(tool.value),
    );

    return (
        <div className={`${styles.toolbar} ${dense ? styles.toolbarDense : ""}`}>
            <Button
                aria-expanded={panel === "add"}
                aria-label="添加文件"
                className={`${styles.addButton} ${panel === "add" ? styles.addButtonActive : ""}`}
                data-ai-chat-add-trigger="true"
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
                        const actionOpen = action.value === "plugins" && panel === "plugins";

                        return (
                            <Button
                                aria-expanded={action.value === "plugins" ? panel === "plugins" : undefined}
                                className={`${styles.workToolButton} ${actionOpen ? styles.workToolButtonOpen : ""}`}
                                data-ai-chat-project-trigger={action.value === "project" ? "true" : undefined}
                                key={action.value}
                                onClick={() => {
                                    if (action.value === "plugins") {
                                        onTogglePluginsPanel();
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
                    {visibleTools.map((tool) => (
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
                {variant === "work" ? (
                    <>
                        <Popup
                            attach="body"
                            content={skillPanel}
                            destroyOnClose
                            onVisibleChange={onSkillPanelOpenChange}
                            overlayInnerStyle={{ padding: 0, width: "min(560px, calc(100vw - 32px))" }}
                            placement="top-right"
                            trigger="click"
                            visible={skillPanelOpen}
                        >
                            <Button
                                aria-expanded={skillPanelOpen}
                                aria-label="选择技能"
                                className={`${styles.workToolButton} ${skillPanelOpen ? styles.workToolButtonOpen : ""}`}
                                title="选择技能"
                                type="button"
                                variant="text"
                            >
                                <Boxes size={16} strokeWidth={1.8} />
                                技能
                            </Button>
                        </Popup>
                        <ChatInputToolbarToggle
                            active={webSearchEnabled}
                            ariaLabel={webSearchEnabled ? "关闭联网搜索" : "开启联网搜索"}
                            disabled={!webSearchAvailable}
                            icon={<Globe size={16} strokeWidth={1.8} />}
                            label="联网"
                            onClick={onToggleWebSearch}
                            title={
                                webSearchAvailable
                                    ? webSearchEnabled
                                        ? "联网搜索已开启"
                                        : "开启联网搜索"
                                    : "联网搜索服务未配置"
                            }
                        />
                        <ChatInputToolbarToggle
                            active={thinkingEnabled}
                            ariaLabel={thinkingEnabled ? "关闭深度思考" : "开启深度思考"}
                            disabled={!thinkingAvailable}
                            icon={<Lightbulb size={16} strokeWidth={1.8} />}
                            label="深度思考"
                            onClick={onToggleThinking}
                            title={
                                thinkingAvailable
                                    ? thinkingEnabled
                                        ? "深度思考已开启"
                                        : "开启深度思考"
                                    : "当前模型不支持深度思考"
                            }
                        />
                    </>
                ) : null}
                {showFeatureParams && capsule ? (
                    <ChatInputFeatureParams
                        catalog={featureCatalog}
                        kind={capsule.kind}
                        onChange={onFeatureParamsChange}
                        params={featureParams}
                    />
                ) : (
                    <ChatInputModelMenu {...chatModelMenu} />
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
