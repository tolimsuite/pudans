import type { CSSProperties } from "react";

import { Sparkles } from "lucide-react";
import { HelpCircleIcon } from "tdesign-icons-react";
import { Button, Slider, Switch, Tooltip } from "tdesign-react";

import styles from "../../styles/floating-chat-composer.module.css";
import {
    type ComposerMediaMode,
    type ComposerModelOption,
    type ComposerSettingsValue,
    type ComposerToolMode,
    composerBackgroundOptions,
    composerDurationBounds,
    composerHasParameter,
    composerRatioOptions,
    composerResolutionKey,
    composerResolutionOptions,
} from "./composer-types";

const DURATION_MARK_CANDIDATES = [1, 2, 4, 5, 10, 15, 30] as const;

// 时长刻度只为当前模型的边界生成，避免滑块挤满所有可选秒数
function durationMarks(min: number, max: number): Record<number, string> {
    const values = new Set([min, ...DURATION_MARK_CANDIDATES.filter((value) => value >= min && value <= max), max]);

    return Object.fromEntries([...values].sort((left, right) => left - right).map((value) => [value, `${value}s`]));
}

function ratioPreviewStyle(ratio: string): CSSProperties {
    const [width, height] = ratio.split(":").map(Number);
    const scale = Math.min(32 / width, 22 / height);

    return {
        height: `${height * scale}px`,
        width: `${width * scale}px`,
    };
}

type ComposerSettingsProps = {
    mediaMode: ComposerMediaMode;
    model?: ComposerModelOption;
    onChange: (next: Partial<ComposerSettingsValue>) => void;
    toolMode: ComposerToolMode;
    value: ComposerSettingsValue;
};

export function ComposerSettings({ mediaMode, model, onChange, toolMode, value }: ComposerSettingsProps) {
    const resolutionKey = composerResolutionKey(model, mediaMode);
    const resolutionOptions = composerResolutionOptions(model, mediaMode);
    const ratioOptions = composerRatioOptions(model, mediaMode, toolMode);
    const backgroundOptions = composerBackgroundOptions(model, mediaMode);
    const durationBounds = composerDurationBounds(model, mediaMode);
    const duration = Math.min(durationBounds.max, Math.max(durationBounds.min, value.duration));
    const showResolution = composerHasParameter(model, mediaMode, resolutionKey) && resolutionOptions.length > 0;
    const showBackground = mediaMode === "image" && composerHasParameter(model, mediaMode, "background");
    const showRatio =
        composerHasParameter(model, mediaMode, "ratio") &&
        ratioOptions.length > 0 &&
        toolMode !== "frame" &&
        toolMode !== "edit" &&
        toolMode !== "motion" &&
        toolMode !== "continue";
    const showDuration =
        mediaMode === "video" &&
        composerHasParameter(model, mediaMode, "duration") &&
        toolMode !== "edit" &&
        toolMode !== "motion";
    const showPreviewMode = mediaMode === "video" && composerHasParameter(model, mediaMode, "previewMode");

    return (
        <div className={`${styles.theme} ${styles.settingsPanel}`}>
            {showPreviewMode ? (
                <div className={styles.settingsHeader}>
                    <span className={styles.previewModeLabel}>
                        预览模式
                        <Tooltip content="预览模式">
                            <span className={styles.previewHelp}>
                                <HelpCircleIcon size={14} />
                            </span>
                        </Tooltip>
                    </span>
                    <Switch
                        className={styles.previewSwitch}
                        onChange={(previewMode) => onChange({ previewMode })}
                        size="small"
                        value={value.previewMode}
                    />
                </div>
            ) : null}
            {showResolution ? (
                <section className={styles.settingsCard}>
                    <span className={styles.settingsLabel}>{resolutionKey === "size" ? "尺寸" : "分辨率"}</span>
                    <div
                        aria-label={resolutionKey === "size" ? "尺寸" : "分辨率"}
                        className={`${styles.resolutionGrid} ${mediaMode === "image" ? styles.tripleOptionGrid : ""}`}
                        role="radiogroup"
                    >
                        {resolutionOptions.map((resolution) => {
                            const active = resolution === value.resolution;

                            return (
                                <Button
                                    aria-checked={active}
                                    className={`${styles.optionTile} ${active ? styles.optionTileActive : ""}`}
                                    key={resolution}
                                    onClick={() => onChange({ resolution })}
                                    role="radio"
                                    type="button"
                                    variant="text"
                                >
                                    {resolution}
                                </Button>
                            );
                        })}
                    </div>
                </section>
            ) : null}
            {showBackground ? (
                <section className={styles.settingsCard}>
                    <span className={styles.settingsLabel}>背景</span>
                    <div
                        aria-label="背景"
                        className={`${styles.resolutionGrid} ${styles.tripleOptionGrid}`}
                        role="radiogroup"
                    >
                        {backgroundOptions.map((option) => {
                            const active = option.value === value.background;

                            return (
                                <Button
                                    aria-checked={active}
                                    className={`${styles.optionTile} ${active ? styles.optionTileActive : ""}`}
                                    key={option.value}
                                    onClick={() => onChange({ background: option.value })}
                                    role="radio"
                                    type="button"
                                    variant="text"
                                >
                                    {option.label}
                                </Button>
                            );
                        })}
                    </div>
                </section>
            ) : null}
            {showRatio ? (
                <section className={styles.settingsCard}>
                    <span className={styles.settingsLabel}>宽高比</span>
                    <div
                        aria-label="宽高比"
                        className={`${styles.ratioGrid} ${mediaMode === "image" ? styles.imageRatioGrid : ""}`}
                        role="radiogroup"
                    >
                        {ratioOptions.map((ratio) => {
                            const active = ratio === value.ratio;

                            return (
                                <Button
                                    aria-checked={active}
                                    aria-label={`宽高比 ${ratio}`}
                                    className={`${styles.ratioOption} ${active ? styles.ratioOptionActive : ""}`}
                                    key={ratio}
                                    onClick={() => onChange({ ratio })}
                                    role="radio"
                                    type="button"
                                    variant="text"
                                >
                                    <span className={styles.ratioPreviewBox}>
                                        {ratio === "自动" ? (
                                            <Sparkles size={18} />
                                        ) : (
                                            <span className={styles.ratioPreview} style={ratioPreviewStyle(ratio)} />
                                        )}
                                    </span>
                                    <span>{ratio}</span>
                                </Button>
                            );
                        })}
                    </div>
                </section>
            ) : null}
            {showDuration ? (
                <section className={`${styles.settingsCard} ${styles.durationCard}`}>
                    <div className={styles.settingsSectionHeader}>
                        <span className={styles.settingsLabel}>时长</span>
                        <span className={styles.durationValue}>{duration}s</span>
                    </div>
                    <Slider
                        aria-label="时长"
                        className={styles.durationSlider}
                        marks={durationMarks(durationBounds.min, durationBounds.max)}
                        max={durationBounds.max}
                        min={durationBounds.min}
                        onChange={(nextDuration) => onChange({ duration: Number(nextDuration) })}
                        step={durationBounds.step}
                        value={duration}
                    />
                </section>
            ) : null}
        </div>
    );
}
