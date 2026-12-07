import { useState } from "react";

import { AdjustmentIcon, ChevronDownIcon, ChevronRightIcon, SoundIcon } from "tdesign-icons-react";
import { Avatar, Button, Popup, Tooltip } from "tdesign-react";

import styles from "../../styles/floating-chat-composer.module.css";
import { ComposerAudioAdvancedDialog, type ComposerAudioAdvancedTab } from "./composer-audio-advanced-dialog";
import { ComposerAudioEmotionPanel } from "./composer-audio-emotion-panel";
import { ComposerAudioSettings, formatComposerAudioSpeed } from "./composer-audio-settings";
import type { ComposerAudioSettingsValue } from "./composer-types";

type ComposerAudioToolbarProps = {
    languageOptions: readonly { label: string; value: string }[];
    modelId?: string;
    onChangeSettings: (next: Partial<ComposerAudioSettingsValue>) => void;
    onToggleTag: (tag: string) => void;
    selectedTags: readonly string[];
    settings: ComposerAudioSettingsValue;
};

export function ComposerAudioToolbar({
    languageOptions,
    modelId,
    onChangeSettings,
    onToggleTag,
    selectedTags,
    settings,
}: ComposerAudioToolbarProps) {
    const [advancedTab, setAdvancedTab] = useState<ComposerAudioAdvancedTab>("library");
    const [advancedVisible, setAdvancedVisible] = useState(false);
    const [emotionVisible, setEmotionVisible] = useState(false);
    const [settingsVisible, setSettingsVisible] = useState(false);
    const [voiceVisible, setVoiceVisible] = useState(false);

    const voiceLabel = settings.voiceName?.trim() || "选择音色";
    const voiceInitial = settings.voiceName?.trim().slice(0, 1) || "音";

    const openAdvanced = (tab: ComposerAudioAdvancedTab) => {
        setVoiceVisible(false);
        setAdvancedTab(tab);
        setAdvancedVisible(true);
    };

    return (
        <>
            <div className={styles.audioBar}>
                <Popup
                    content={<ComposerAudioEmotionPanel onToggleTag={onToggleTag} selectedTags={selectedTags} />}
                    onVisibleChange={setEmotionVisible}
                    overlayClassName={styles.audioPanelPopup}
                    placement="top-left"
                    trigger="click"
                    visible={emotionVisible}
                >
                    <Button className={styles.audioControl} type="button" variant="text">
                        <span aria-hidden className={styles.audioSlash}>
                            /
                        </span>
                        <span>语气标签</span>
                    </Button>
                </Popup>
                <Popup
                    content={
                        <div className={`${styles.theme} ${styles.audioVoiceMenu}`}>
                            <Button
                                className={styles.audioVoiceMenuItem}
                                onClick={() => openAdvanced("library")}
                                type="button"
                                variant="text"
                            >
                                <span>音色库</span>
                                <ChevronRightIcon size={14} />
                            </Button>
                            <Button
                                className={styles.audioVoiceMenuItem}
                                onClick={() => openAdvanced("clone")}
                                type="button"
                                variant="text"
                            >
                                <span>创建音色</span>
                                <ChevronRightIcon size={14} />
                            </Button>
                        </div>
                    }
                    onVisibleChange={setVoiceVisible}
                    overlayClassName={styles.audioVoicePopup}
                    placement="top-left"
                    trigger="click"
                    visible={voiceVisible}
                >
                    <Button
                        aria-label={`当前音色：${voiceLabel}`}
                        className={styles.audioVoiceButton}
                        type="button"
                        variant="text"
                    >
                        <Avatar className={styles.audioVoiceAvatar} size="22px">
                            {voiceInitial}
                        </Avatar>
                        <span>{voiceLabel}</span>
                        <ChevronDownIcon className={styles.audioControlArrow} size={12} />
                    </Button>
                </Popup>
                <Popup
                    content={
                        <ComposerAudioSettings
                            fields={["volume", "speed"]}
                            onChange={onChangeSettings}
                            value={settings}
                        />
                    }
                    onVisibleChange={setSettingsVisible}
                    overlayClassName={styles.audioSettingsPopup}
                    placement="top-left"
                    trigger="click"
                    visible={settingsVisible}
                >
                    <Button
                        aria-label={`音频设置：音量 ${settings.volume}，语速 ${formatComposerAudioSpeed(settings.speed)}`}
                        className={`${styles.audioControl} ${styles.audioSettingsButton}`}
                        type="button"
                        variant="text"
                    >
                        <SoundIcon size={16} />
                        <span>{settings.volume}</span>
                        <span aria-hidden className={styles.audioDivider} />
                        <span>{formatComposerAudioSpeed(settings.speed)}</span>
                        <ChevronDownIcon className={styles.audioControlArrow} size={12} />
                    </Button>
                </Popup>
                <Tooltip content="更多参数">
                    <Button
                        aria-label="更多参数"
                        className={styles.audioAdvancedButton}
                        icon={<AdjustmentIcon size={16} />}
                        onClick={() => openAdvanced("library")}
                        shape="circle"
                        type="button"
                        variant="text"
                    />
                </Tooltip>
            </div>
            {advancedVisible ? (
                <ComposerAudioAdvancedDialog
                    initialTab={advancedTab}
                    languageOptions={languageOptions}
                    modelId={modelId}
                    onChangeSettings={onChangeSettings}
                    onClose={() => setAdvancedVisible(false)}
                    settings={settings}
                />
            ) : null}
        </>
    );
}
