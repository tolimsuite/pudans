"use client";

import { type ReactNode, useState } from "react";

import {
    AudioLines,
    Check,
    ChevronDown,
    Clock3,
    Eye,
    Frame,
    Hash,
    LoaderCircle,
    Mic,
    Palette,
    RefreshCw,
    ScanLine,
    Sparkles,
    Square,
} from "lucide-react";
import { Button, Popup } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";
import {
    type AiCreationModelChoice,
    type AiCreationParameterDefinition,
    creationParameterDefinitions,
    normalizeCreationFeatureParams,
    resolveCreationModel,
} from "./chat-input-catalog";
import { ChatInputModelIcon } from "./chat-input-model-icon";
import type { AiChatComposerFeatureKind, AiChatComposerFeatureParams } from "./chat-input-types";

type ParamOption = {
    disabled?: boolean;
    icon?: ReactNode;
    label: string;
    value: string;
};

type ParamMenuProps = {
    icon: ReactNode;
    label: string;
    onChange: (value: string) => void;
    options: readonly ParamOption[];
    value?: string;
};

const FEATURE_PARAM_KINDS: ReadonlySet<AiChatComposerFeatureKind> = new Set([
    "image",
    "podcast",
    "transcription",
    "video",
]);

export type ChatInputFeatureParamsCatalog = {
    error: boolean;
    loading: boolean;
    models: readonly AiCreationModelChoice[];
    onRetry: () => void;
};

type ChatInputFeatureParamsProps = {
    catalog: ChatInputFeatureParamsCatalog;
    kind: AiChatComposerFeatureKind;
    onChange: (next: AiChatComposerFeatureParams) => void;
    onToggleRecording: () => void;
    params: AiChatComposerFeatureParams;
    recordingSeconds: number | null;
};

export function hasFeatureParams(kind: AiChatComposerFeatureKind): boolean {
    return FEATURE_PARAM_KINDS.has(kind);
}

function ParamMenu({ icon, label, onChange, options, value }: ParamMenuProps) {
    const [visible, setVisible] = useState(false);
    const selected =
        options.find((option) => option.value === value && !option.disabled) ??
        options.find((option) => !option.disabled);

    if (!selected) {
        return null;
    }

    return (
        <Popup
            content={
                <div aria-label={`${label}选择`} className={styles.paramMenu} role="listbox">
                    <span className={styles.paramMenuTitle}>{label}</span>
                    {options.map((option) => (
                        <Button
                            aria-selected={option.value === selected.value}
                            className={`${styles.paramOption} ${
                                option.value === selected.value ? styles.paramOptionActive : ""
                            }`}
                            disabled={option.disabled}
                            key={option.value}
                            onClick={() => {
                                onChange(option.value);
                                setVisible(false);
                            }}
                            role="option"
                            type="button"
                            variant="text"
                        >
                            {option.icon ? <span className={styles.paramOptionIcon}>{option.icon}</span> : null}
                            <span className={styles.paramOptionName}>{option.label}</span>
                            {option.value === selected.value ? (
                                <Check className={styles.paramOptionCheck} size={15} strokeWidth={2} />
                            ) : null}
                        </Button>
                    ))}
                </div>
            }
            onVisibleChange={setVisible}
            overlayClassName={styles.paramPopup}
            placement="top-right"
            trigger="click"
            visible={visible}
        >
            <Button
                aria-expanded={visible}
                aria-label={`${label}：${selected.label}`}
                className={styles.paramButton}
                type="button"
                variant="text"
            >
                {selected.icon ?? icon}
                <span className={styles.paramButtonLabel}>{label}</span>
                <span className={styles.paramButtonValue}>{selected.label}</span>
                <ChevronDown className={styles.paramChevron} size={13} strokeWidth={1.8} />
            </Button>
        </Popup>
    );
}

function parameterIcon(key: string): ReactNode {
    switch (key) {
        case "audio":
        case "voiceId":
            return <AudioLines size={14} strokeWidth={1.8} />;
        case "background":
            return <Palette size={14} strokeWidth={1.8} />;
        case "duration":
            return <Clock3 size={14} strokeWidth={1.8} />;
        case "previewMode":
            return <Eye size={14} strokeWidth={1.8} />;
        case "quantity":
            return <Hash size={14} strokeWidth={1.8} />;
        case "ratio":
            return <Frame size={14} strokeWidth={1.8} />;
        case "resolution":
        case "size":
            return <ScanLine size={14} strokeWidth={1.8} />;
        default:
            return <Sparkles size={14} strokeWidth={1.8} />;
    }
}

function parameterValue(
    params: AiChatComposerFeatureParams,
    definition: AiCreationParameterDefinition,
): string | undefined {
    const values = params as Record<string, unknown>;
    const value = values[definition.key === "voiceId" ? "voice" : definition.key];

    if (definition.type === "boolean") {
        return String(Boolean(value));
    }

    return value === undefined || value === null ? undefined : String(value);
}

function formatRecordingTime(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;

    return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function ParamStatusButton({
    icon,
    label,
    onClick,
    title,
}: {
    icon: ReactNode;
    label: string;
    onClick?: () => void;
    title: string;
}) {
    return (
        <Button
            aria-label={title}
            className={styles.paramButton}
            disabled={!onClick}
            onClick={onClick}
            title={title}
            type="button"
            variant="text"
        >
            {icon}
            <span className={styles.paramButtonLabel}>生成参数</span>
            <span className={styles.paramButtonValue}>{label}</span>
        </Button>
    );
}

export function ChatInputFeatureParams({
    catalog,
    kind,
    onChange,
    onToggleRecording,
    params,
    recordingSeconds,
}: ChatInputFeatureParamsProps) {
    if (kind === "transcription") {
        const recording = recordingSeconds !== null;

        return (
            <Button
                aria-label={recording ? "停止录音" : "开始录音"}
                aria-pressed={recording}
                className={`${styles.recordingButton} ${recording ? styles.recordingButtonActive : ""}`}
                onClick={onToggleRecording}
                type="button"
                variant="text"
            >
                {recording ? (
                    <>
                        <span className={styles.recordingDot} />
                        <span>录音中</span>
                        <span className={styles.recordingTime}>{formatRecordingTime(recordingSeconds)}</span>
                        <Square fill="currentColor" size={10} strokeWidth={0} />
                    </>
                ) : (
                    <>
                        <Mic size={14} strokeWidth={1.8} />
                        <span>开始录音</span>
                    </>
                )}
            </Button>
        );
    }

    if (catalog.models.length === 0) {
        if (catalog.loading) {
            return (
                <ParamStatusButton
                    icon={<LoaderCircle size={14} strokeWidth={1.8} />}
                    label="正在加载可用模型"
                    title="正在加载可用模型"
                />
            );
        }
        if (catalog.error) {
            return (
                <ParamStatusButton
                    icon={<RefreshCw size={14} strokeWidth={1.8} />}
                    label="模型目录加载失败，请重试"
                    onClick={catalog.onRetry}
                    title="模型目录加载失败，请重试"
                />
            );
        }

        return (
            <ParamStatusButton
                icon={<Sparkles size={14} strokeWidth={1.8} />}
                label="暂无可用模型"
                title="暂无可用模型"
            />
        );
    }

    const activeModel = resolveCreationModel(catalog.models, params) ?? catalog.models[0];
    const definitions = creationParameterDefinitions(activeModel.model, kind);
    const update = (next: AiChatComposerFeatureParams) =>
        onChange(normalizeCreationFeatureParams(kind, next, activeModel));

    return (
        <>
            <ParamMenu
                icon={<Sparkles size={14} strokeWidth={1.8} />}
                label="模型"
                onChange={(modelId) => {
                    const model = catalog.models.find((option) => option.id === modelId);

                    if (model) {
                        onChange(
                            normalizeCreationFeatureParams(
                                kind,
                                { ...params, model: model.logicalId, modelId: model.id },
                                model,
                            ),
                        );
                    }
                }}
                options={catalog.models.map((model) => ({
                    icon: <ChatInputModelIcon provider={model.provider ?? ""} />,
                    label: model.label,
                    value: model.id,
                }))}
                value={activeModel.id}
            />
            {definitions.map((definition) => (
                <ParamMenu
                    icon={parameterIcon(definition.key)}
                    key={definition.key}
                    label={definition.label}
                    onChange={(value) => {
                        const next = { ...params } as Record<string, unknown>;

                        next[definition.key] = definition.type === "boolean" ? value === "true" : value;
                        update(next as AiChatComposerFeatureParams);
                    }}
                    options={definition.options}
                    value={parameterValue(params, definition)}
                />
            ))}
        </>
    );
}
