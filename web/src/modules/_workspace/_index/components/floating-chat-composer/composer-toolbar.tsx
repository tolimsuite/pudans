import { useState } from "react";

import { HelpCircleIcon, ThunderIcon } from "tdesign-icons-react";
import { Button, InputNumber, Popup, Switch, Tooltip } from "tdesign-react";

import styles from "../../styles/floating-chat-composer.module.css";
import { ChatInputModelIcon } from "../ai-chat-composer/chat-input-model-icon";
import { ComposerAudioToolbar } from "./composer-audio-toolbar";
import { ComposerModelPanel } from "./composer-model-panel";
import { ComposerSettings } from "./composer-settings";
import {
    type ComposerAudioSettingsValue,
    type ComposerMediaMode,
    type ComposerModelOption,
    type ComposerModelValue,
    type ComposerSettingsValue,
    type ComposerToolMode,
    composerHasParameter,
    composerHasSettings,
    composerLanguageOptions,
    composerQuantityLimit,
    composerResolutionKey,
    getComposerBackgroundLabel,
    normalizeComposerQuantity,
    normalizeComposerSettings,
} from "./composer-types";

type ComposerToolbarProps = {
    audioEnabled: boolean;
    audioSettings: ComposerAudioSettingsValue;
    canSubmit: boolean;
    characterCount: number;
    maxLength: number;
    mediaMode: ComposerMediaMode;
    model: ComposerModelValue;
    models: readonly ComposerModelOption[];
    modelsLoading: boolean;
    multiCamera: boolean;
    onChangeAudioEnabled: (audioEnabled: boolean) => void;
    onChangeAudioSettings: (next: Partial<ComposerAudioSettingsValue>) => void;
    onChangeModel: (model: ComposerModelValue) => void;
    onChangeMultiCamera: (multiCamera: boolean) => void;
    onChangeQuantity: (quantity: number) => void;
    onChangeSettings: (next: Partial<ComposerSettingsValue>) => void;
    onSubmit: () => void;
    quantity: number;
    selectedAudioTags: readonly string[];
    settings: ComposerSettingsValue;
    submitting: boolean;
    toolMode: ComposerToolMode;
    onToggleAudioTag: (tag: string) => void;
};

export function ComposerToolbar({
    audioEnabled,
    audioSettings,
    canSubmit,
    characterCount,
    maxLength,
    mediaMode,
    model,
    models,
    modelsLoading,
    multiCamera,
    onChangeAudioEnabled,
    onChangeAudioSettings,
    onChangeModel,
    onChangeMultiCamera,
    onChangeQuantity,
    onChangeSettings,
    onSubmit,
    quantity,
    selectedAudioTags,
    settings,
    submitting,
    toolMode,
    onToggleAudioTag,
}: ComposerToolbarProps) {
    const [modelVisible, setModelVisible] = useState(false);
    const [settingsVisible, setSettingsVisible] = useState(false);
    const isAudioMode = mediaMode === "audio";
    const currentModel = models.find((option) => option.id === model);
    const currentModelLabel = currentModel?.label ?? (modelsLoading ? "加载模型" : "暂无模型");
    const effectiveSettings = normalizeComposerSettings(mediaMode, currentModel ?? model, settings, toolMode);
    const effectiveQuantity = normalizeComposerQuantity(currentModel ?? model, mediaMode, quantity);
    const backgroundLabel = getComposerBackgroundLabel(effectiveSettings.background);
    const resolutionKey = composerResolutionKey(currentModel ?? model, mediaMode);
    const showResolution = composerHasParameter(currentModel ?? model, mediaMode, resolutionKey);
    const showBackground =
        mediaMode === "image" && composerHasParameter(currentModel ?? model, mediaMode, "background");
    const showRatio =
        composerHasParameter(currentModel ?? model, mediaMode, "ratio") &&
        toolMode !== "frame" &&
        toolMode !== "edit" &&
        toolMode !== "motion" &&
        toolMode !== "continue";
    const showDuration =
        mediaMode === "video" &&
        composerHasParameter(currentModel ?? model, mediaMode, "duration") &&
        toolMode !== "edit" &&
        toolMode !== "motion";
    const showAudio = mediaMode === "video" && composerHasParameter(currentModel ?? model, mediaMode, "audio");
    const showMultiCamera = composerHasParameter(currentModel ?? model, mediaMode, "multiCamera");
    const showQuantity = mediaMode === "image" && composerHasParameter(currentModel ?? model, mediaMode, "quantity");
    const showSettings = composerHasSettings(currentModel ?? model, mediaMode);
    const languageOptions = composerLanguageOptions(currentModel ?? model, mediaMode);
    const settingsSummary = [
        showResolution ? effectiveSettings.resolution : null,
        showBackground ? backgroundLabel : null,
        showRatio ? effectiveSettings.ratio : null,
        showDuration ? `${effectiveSettings.duration} 秒` : null,
    ]
        .filter((part): part is string => Boolean(part))
        .join("，");

    return (
        <div className={`${styles.toolbar} ${isAudioMode ? styles.audioToolbar : ""}`}>
            <span className={styles.counter}>
                {characterCount}/{maxLength}
            </span>
            <div className={styles.toolbarMain}>
                <div className={styles.toolbarLeading}>
                    {isAudioMode ? (
                        <ComposerAudioToolbar
                            languageOptions={languageOptions}
                            modelId={currentModel?.id}
                            onChangeSettings={onChangeAudioSettings}
                            onToggleTag={onToggleAudioTag}
                            selectedTags={selectedAudioTags}
                            settings={audioSettings}
                        />
                    ) : showSettings ? (
                        <Popup
                            content={
                                <ComposerSettings
                                    mediaMode={mediaMode}
                                    model={currentModel}
                                    onChange={onChangeSettings}
                                    toolMode={toolMode}
                                    value={effectiveSettings}
                                />
                            }
                            onVisibleChange={setSettingsVisible}
                            overlayClassName={styles.settingsPopup}
                            placement="top-left"
                            trigger="click"
                            visible={settingsVisible}
                        >
                            <Button
                                aria-label={`生成配置：${settingsSummary || "默认参数"}`}
                                className={styles.settingsCapsule}
                                type="button"
                                variant="text"
                            >
                                {showResolution ? <span>{effectiveSettings.resolution}</span> : null}
                                {showBackground ? (
                                    <>
                                        {showResolution ? <span className={styles.capsuleDivider} /> : null}
                                        <span>{backgroundLabel}</span>
                                    </>
                                ) : null}
                                {showRatio ? (
                                    <>
                                        {showResolution || showBackground ? (
                                            <span className={styles.capsuleDivider} />
                                        ) : null}
                                        <span>{effectiveSettings.ratio}</span>
                                    </>
                                ) : null}
                                {showDuration ? (
                                    <>
                                        {showResolution || showBackground || showRatio ? (
                                            <span className={styles.capsuleDivider} />
                                        ) : null}
                                        <span>{effectiveSettings.duration}s</span>
                                    </>
                                ) : null}
                            </Button>
                        </Popup>
                    ) : null}
                    {!isAudioMode && showAudio ? (
                        <div className={styles.textTools}>
                            {showAudio ? (
                                <span className={styles.toggleOption}>
                                    <span className={styles.toggleLabel}>
                                        音频
                                        <Tooltip content="音频">
                                            <span className={styles.previewHelp}>
                                                <HelpCircleIcon size={14} />
                                            </span>
                                        </Tooltip>
                                    </span>
                                    <Switch
                                        aria-label="音频"
                                        className={styles.gradientSwitch}
                                        onChange={onChangeAudioEnabled}
                                        size="small"
                                        value={audioEnabled}
                                    />
                                </span>
                            ) : null}
                            {showMultiCamera ? (
                                <span className={styles.toggleOption}>
                                    <span className={styles.toggleLabel}>
                                        多镜头
                                        <Tooltip content="多镜头">
                                            <span className={styles.previewHelp}>
                                                <HelpCircleIcon size={14} />
                                            </span>
                                        </Tooltip>
                                    </span>
                                    <Switch
                                        aria-label="多镜头"
                                        className={styles.gradientSwitch}
                                        onChange={onChangeMultiCamera}
                                        size="small"
                                        value={multiCamera}
                                    />
                                </span>
                            ) : null}
                        </div>
                    ) : null}
                </div>
                <div className={styles.toolbarActions}>
                    <Popup
                        content={
                            <ComposerModelPanel
                                loading={modelsLoading}
                                mediaMode={mediaMode}
                                models={models}
                                onChange={(nextModel) => {
                                    onChangeModel(nextModel);
                                    setModelVisible(false);
                                }}
                                value={model}
                            />
                        }
                        onVisibleChange={setModelVisible}
                        overlayClassName={styles.modelPopup}
                        placement="top-right"
                        trigger="click"
                        visible={modelVisible}
                    >
                        <Button
                            aria-label={`模型：${currentModelLabel}`}
                            className={styles.modelButton}
                            icon={<ChatInputModelIcon provider={currentModel?.provider ?? ""} />}
                            type="button"
                            variant="text"
                        >
                            {currentModelLabel}
                        </Button>
                    </Popup>
                    {showQuantity ? (
                        <InputNumber
                            className={styles.quantity}
                            max={composerQuantityLimit(currentModel, mediaMode)}
                            min={1}
                            onChange={(value) =>
                                onChangeQuantity(
                                    normalizeComposerQuantity(currentModel ?? model, mediaMode, Number(value)),
                                )
                            }
                            size="small"
                            theme="row"
                            value={effectiveQuantity}
                        />
                    ) : null}
                    <Button
                        className={styles.sendButton}
                        disabled={!canSubmit || submitting}
                        loading={submitting}
                        onClick={onSubmit}
                        type="button"
                    >
                        生成
                        {submitting ? null : <ThunderIcon />}
                    </Button>
                </div>
            </div>
        </div>
    );
}
