"use client";

import { useState } from "react";

import { Check, ChevronRight, LoaderCircle, RefreshCw, Workflow } from "lucide-react";
import { Button, Popup } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";
import type { AiChatModelChoice, AiReasoningChoice } from "./chat-input-catalog";
import { ChatInputModelIcon } from "./chat-input-model-icon";

export type ChatInputModelMenuProps = {
    error: boolean;
    loading: boolean;
    models: readonly AiChatModelChoice[];
    onChange: (modelId: string) => void;
    onReasoningChange: (reasoning: string | undefined) => void;
    onRetry: () => void;
    reasoning?: string;
    reasoningOptions: readonly AiReasoningChoice[];
    selectedModel: AiChatModelChoice | null;
};

export function ChatInputModelMenu({
    error,
    loading,
    models,
    onChange,
    onReasoningChange,
    onRetry,
    reasoning,
    reasoningOptions,
    selectedModel,
}: ChatInputModelMenuProps) {
    const [open, setOpen] = useState(false);
    const [reasoningOpen, setReasoningOpen] = useState(false);
    const activeReasoning =
        selectedModel?.supportsReasoning && reasoningOptions.length > 0
            ? (reasoningOptions.find((option) => option.value === reasoning) ?? reasoningOptions[0])
            : null;
    const triggerLabel = selectedModel?.label ?? (loading ? "模型加载中" : error ? "模型加载失败" : "暂无可用模型");
    const ariaLabel = activeReasoning
        ? `模型：${selectedModel?.label ?? triggerLabel}，推理强度：${activeReasoning.label}`
        : `模型：${selectedModel?.label ?? triggerLabel}`;

    return (
        <Popup
            content={
                <div className={styles.modelMenu}>
                    <div className={styles.modelList}>
                        {models.length > 0 ? (
                            models.map((model) => (
                                <Button
                                    className={styles.modelOption}
                                    disabled={model.placeholder}
                                    key={model.id}
                                    onClick={() => {
                                        if (model.placeholder) {
                                            return;
                                        }

                                        onChange(model.id);
                                        setOpen(false);
                                    }}
                                    title={model.description ?? model.logicalName}
                                    type="button"
                                    variant="text"
                                >
                                    <span aria-hidden className={styles.modelIcon}>
                                        <ChatInputModelIcon provider={model.provider} />
                                    </span>
                                    <span className={styles.modelName}>{model.label}</span>
                                    {model.badge ? <span className={styles.modelBadge}>{model.badge}</span> : null}
                                    {model.id === selectedModel?.id ? (
                                        <Check className={styles.modelCheck} size={18} strokeWidth={1.8} />
                                    ) : null}
                                </Button>
                            ))
                        ) : loading ? (
                            <Button className={styles.modelOption} disabled type="button" variant="text">
                                <LoaderCircle className={styles.modelIcon} size={16} strokeWidth={1.8} />
                                <span className={styles.modelName}>正在加载可用模型</span>
                            </Button>
                        ) : error ? (
                            <Button
                                className={styles.modelOption}
                                onClick={onRetry}
                                title="模型目录加载失败，请重试"
                                type="button"
                                variant="text"
                            >
                                <RefreshCw className={styles.modelIcon} size={16} strokeWidth={1.8} />
                                <span className={styles.modelName}>模型目录加载失败，请重试</span>
                            </Button>
                        ) : (
                            <Button className={styles.modelOption} disabled type="button" variant="text">
                                <span aria-hidden className={styles.modelIcon}>
                                    <ChatInputModelIcon provider="auto" />
                                </span>
                                <span className={styles.modelName}>暂无可用模型</span>
                            </Button>
                        )}
                    </div>

                    {activeReasoning ? (
                        <>
                            <div className={styles.modelDivider} />

                            <div className={styles.reasoningWrap}>
                                <Button
                                    className={styles.reasoningButton}
                                    onClick={() => setReasoningOpen((current) => !current)}
                                    type="button"
                                    variant="text"
                                >
                                    <Workflow size={16} strokeWidth={1.4} />
                                    <span className={styles.reasoningLabel}>推理强度</span>
                                    <span className={styles.reasoningValue}>{activeReasoning.label}</span>
                                    <ChevronRight className={styles.reasoningArrow} size={15} strokeWidth={1.8} />
                                </Button>

                                {reasoningOpen ? (
                                    <div className={styles.reasoningMenu}>
                                        {reasoningOptions.map((option) => (
                                            <Button
                                                className={`${styles.reasoningOption} ${
                                                    option.value === activeReasoning.value
                                                        ? styles.reasoningOptionActive
                                                        : ""
                                                }`}
                                                key={option.value}
                                                onClick={() => {
                                                    onReasoningChange(option.value);
                                                    setReasoningOpen(false);
                                                }}
                                                type="button"
                                                variant="text"
                                            >
                                                <span>
                                                    {option.label}
                                                    {option.standard ? (
                                                        <span className={styles.modelBadge}>标准</span>
                                                    ) : null}
                                                </span>
                                                {option.value === activeReasoning.value ? (
                                                    <Check size={17} strokeWidth={1.8} />
                                                ) : null}
                                            </Button>
                                        ))}
                                    </div>
                                ) : null}
                            </div>
                        </>
                    ) : null}
                </div>
            }
            onVisibleChange={(visible) => {
                setOpen(visible);

                if (!visible) {
                    setReasoningOpen(false);
                }
            }}
            overlayClassName={styles.modelPopup}
            placement="top-right"
            trigger="click"
            visible={open}
        >
            <Button aria-label={ariaLabel} className={styles.modelButton} type="button" variant="text">
                <span aria-hidden className={styles.modelButtonIcon}>
                    <ChatInputModelIcon provider={selectedModel?.provider ?? ""} />
                </span>
                {triggerLabel}
                {activeReasoning ? <span className={styles.modelButtonReasoning}>{activeReasoning.label}</span> : null}
                <ChevronRight className={styles.modeArrow} size={14} strokeWidth={1.8} />
            </Button>
        </Popup>
    );
}
