import { useEffect, useMemo, useRef, useState } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircleFilledIcon, HelpCircleIcon, PauseCircleIcon, PlayCircleIcon } from "tdesign-icons-react";
import { Alert, Avatar, Button, Empty, Select, Skeleton, Tabs, Textarea, Tooltip } from "tdesign-react";

import { GlobalDialog } from "@/components/ui/global-dialog";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import {
    type VoiceProfile,
    listMyVoices,
    listPublicVoices,
    previewVoice,
} from "@/modules/_workspace/_console/modules/dans/composables/_dans";
import {
    defaultVoicePreviewText,
    normalizeVoiceLanguage,
    voiceLanguageLabel,
    voiceLanguageOptions,
} from "@/modules/_workspace/_console/modules/dans/voice-library/composables/_voice-language";
import {
    voiceKindLabel,
    voiceMetaText,
    voicePreviewUrl,
} from "@/modules/_workspace/_console/modules/dans/voice-library/composables/_voice-meta";

import styles from "../../styles/floating-chat-composer.module.css";
import { ComposerAudioSettings } from "./composer-audio-settings";
import { ComposerAudioVoiceClone } from "./composer-audio-voice-clone";
import type { ComposerAudioSettingsValue } from "./composer-types";

const AUDIO_ADVANCED_TABS = [
    { label: "音色库", value: "library" },
    { label: "音色复刻", value: "clone" },
] as const;

export type ComposerAudioAdvancedTab = (typeof AUDIO_ADVANCED_TABS)[number]["value"];

const FALLBACK_LANGUAGE_OPTIONS = voiceLanguageOptions("CLONED").flatMap((group) => group.children);

const VOICE_AVATAR_GRADIENTS = [
    "linear-gradient(145deg, #ea8d67, #9f5b4b)",
    "linear-gradient(145deg, #7d8cf1, #4b55a8)",
    "linear-gradient(145deg, #5fbfa8, #34726c)",
    "linear-gradient(145deg, #e2a05a, #a5642f)",
    "linear-gradient(145deg, #d77c9f, #8a4562)",
] as const;

type ComposerAudioAdvancedDialogProps = {
    initialTab: ComposerAudioAdvancedTab;
    languageOptions: readonly { label: string; value: string }[];
    modelId?: string;
    onChangeSettings: (next: Partial<ComposerAudioSettingsValue>) => void;
    onClose: () => void;
    settings: ComposerAudioSettingsValue;
};

function voiceDescription(voice: VoiceProfile): string {
    const style = voiceMetaText(voice, "style");
    const language = voiceLanguageLabel(voiceMetaText(voice, "language"));
    const details = [style, language].filter(Boolean).join(" · ");

    return details || voiceKindLabel(voice.kind);
}

function voiceAvatarStyle(voice: VoiceProfile) {
    const source = voice.name ?? voice.id;
    const hash = [...source].reduce((total, character) => total + character.codePointAt(0)!, 0);

    return { background: VOICE_AVATAR_GRADIENTS[hash % VOICE_AVATAR_GRADIENTS.length] };
}

export function ComposerAudioAdvancedDialog({
    initialTab,
    languageOptions,
    modelId,
    onChangeSettings,
    onClose,
    settings,
}: ComposerAudioAdvancedDialogProps) {
    const [tab, setTab] = useState<ComposerAudioAdvancedTab>(initialTab);
    const [playingId, setPlayingId] = useState<string>();
    const [previewingId, setPreviewingId] = useState<string>();
    const audioRef = useRef<HTMLAudioElement>(null);
    const initialVoiceAppliedRef = useRef(false);
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();

    const publicQuery = useQuery({
        queryFn: () => listPublicVoices(100),
        queryKey: ["dans", "voices", "public"],
    });
    const mineQuery = useQuery({
        queryFn: () => listMyVoices(100),
        queryKey: ["dans", "voices", "mine"],
    });
    const voices = useMemo(() => {
        const voiceMap = new Map<string, VoiceProfile>();

        for (const voice of [...(publicQuery.data?.items ?? []), ...(mineQuery.data?.items ?? [])]) {
            if (voice.status === "ACTIVE") {
                voiceMap.set(voice.id, voice);
            }
        }

        return [...voiceMap.values()];
    }, [mineQuery.data?.items, publicQuery.data?.items]);
    const compatibleVoices = useMemo(() => {
        const target = modelId?.trim().toLowerCase();

        return target
            ? voices.filter((voice) => {
                  const voiceModel = voice.providerModelId?.trim().toLowerCase();

                  return !voiceModel || voiceModel === target;
              })
            : voices;
    }, [modelId, voices]);
    const loading = (publicQuery.isPending || mineQuery.isPending) && voices.length === 0;
    const error =
        voices.length === 0 && (publicQuery.error ?? mineQuery.error)
            ? consoleErrorMessage(publicQuery.error ?? mineQuery.error, "音色列表加载失败。")
            : undefined;

    const stopPreview = () => {
        const audio = audioRef.current;

        if (audio) {
            audio.pause();
            audio.currentTime = 0;
        }
        setPlayingId(undefined);
    };

    const selectVoice = (voice: VoiceProfile) => {
        onChangeSettings({ voiceId: voice.id, voiceName: voice.name ?? voice.id });
    };

    const togglePreview = async (voice: VoiceProfile) => {
        const audio = audioRef.current;

        if (!audio) {
            prompt.warning({ content: "当前浏览器无法播放试听音频。" });
            return;
        }
        if (playingId === voice.id) {
            stopPreview();
            return;
        }
        if (previewingId === voice.id) {
            return;
        }
        audio.pause();
        audio.currentTime = 0;
        setPreviewingId(voice.id);
        try {
            const language = normalizeVoiceLanguage(voiceMetaText(voice, "language"));
            const text = voiceMetaText(voice, "sampleText") ?? defaultVoicePreviewText(language);
            const url = voicePreviewUrl(voice) ?? (await previewVoice(voice.id, { language, text }));
            audio.src = url;
            await audio.play();
            setPlayingId(voice.id);
        } catch (playError) {
            prompt.error({ content: consoleErrorMessage(playError, "试听音频加载失败。") });
            setPlayingId(undefined);
        } finally {
            setPreviewingId(undefined);
        }
    };

    const close = () => {
        stopPreview();
        onClose();
    };

    const refreshVoices = () => {
        void Promise.all([publicQuery.refetch(), mineQuery.refetch()]);
    };

    const handleCreated = async (voice: VoiceProfile) => {
        await queryClient.invalidateQueries({ queryKey: ["dans", "voices"] });
        if (voice.status === "ACTIVE") {
            selectVoice(voice);
            setTab("library");
            return;
        }
        prompt.info({ content: "音色已提交，审核通过后可在音色库中选择。" });
        setTab("library");
    };

    const changeTab = (nextTab: ComposerAudioAdvancedTab) => {
        if (nextTab !== "library") {
            stopPreview();
        }
        setTab(nextTab);
    };

    const displayLanguageOptions = useMemo(() => {
        const options = languageOptions.length > 0 ? languageOptions : FALLBACK_LANGUAGE_OPTIONS;

        return options.map((option) => {
            const value = String(option.value);

            return {
                label: value === "other" ? "其他语种" : (voiceLanguageLabel(value) ?? option.label),
                value,
            };
        });
    }, [languageOptions]);

    useEffect(() => {
        if (initialVoiceAppliedRef.current || compatibleVoices.length === 0) {
            return;
        }
        if (settings.voiceId && compatibleVoices.some((voice) => voice.id === settings.voiceId)) {
            return;
        }

        initialVoiceAppliedRef.current = true;
        onChangeSettings({
            voiceId: compatibleVoices[0].id,
            voiceName: compatibleVoices[0].name ?? compatibleVoices[0].id,
        });
    }, [compatibleVoices, onChangeSettings, settings.voiceId]);

    useEffect(
        () => () => {
            audioRef.current?.pause();
        },
        [],
    );

    return (
        <GlobalDialog
            destroyOnClose
            footer={false}
            onClose={close}
            open
            title={false}
            width="min(480px, calc(100vw - 32px))"
        >
            <div className={`${styles.theme} ${styles.audioAdvancedDialog}`}>
                <div className={styles.audioAdvancedTabs}>
                    <Tabs
                        list={AUDIO_ADVANCED_TABS.map((item) => ({ label: item.label, value: item.value }))}
                        onChange={(value) => changeTab(String(value) as ComposerAudioAdvancedTab)}
                        value={tab}
                    />
                </div>

                {tab === "library" ? (
                    <div className={styles.audioAdvancedBody}>
                        <section className={styles.audioAdvancedSection}>
                            <div className={styles.audioAdvancedSectionHeader}>
                                <h3 className={styles.audioAdvancedSectionTitle}>音色</h3>
                                {compatibleVoices.length > 0 ? (
                                    <span className={styles.audioAdvancedCount}>{compatibleVoices.length} 个可用</span>
                                ) : null}
                            </div>
                            {error ? (
                                <Alert
                                    message={error}
                                    operation={
                                        <Button onClick={refreshVoices} size="small" type="button" variant="text">
                                            重试
                                        </Button>
                                    }
                                    theme="error"
                                />
                            ) : loading ? (
                                <div className={styles.audioVoiceGrid}>
                                    {Array.from({ length: 2 }, (_, index) => (
                                        <Skeleton animation="gradient" key={index} rowCol={[1, 2]} />
                                    ))}
                                </div>
                            ) : compatibleVoices.length === 0 ? (
                                <Empty
                                    action={
                                        <Button onClick={() => changeTab("clone")} variant="outline">
                                            去音色复刻
                                        </Button>
                                    }
                                    description={
                                        voices.length === 0
                                            ? "暂无可用音色，可前往音色复刻创建。"
                                            : "当前模型暂无可用音色。"
                                    }
                                />
                            ) : (
                                <div aria-label="可用音色" className={styles.audioVoiceGrid} role="radiogroup">
                                    {compatibleVoices.map((voice) => {
                                        const active = voice.id === settings.voiceId;

                                        return (
                                            <div
                                                className={`${styles.audioVoiceCard} ${
                                                    active ? styles.audioVoiceCardActive : ""
                                                }`}
                                                key={voice.id}
                                            >
                                                <button
                                                    aria-checked={active}
                                                    className={styles.audioVoiceCardMain}
                                                    onClick={() => selectVoice(voice)}
                                                    role="radio"
                                                    type="button"
                                                >
                                                    <Avatar
                                                        className={styles.audioVoiceAvatar}
                                                        size="38px"
                                                        style={voiceAvatarStyle(voice)}
                                                    >
                                                        {(voice.name ?? voice.id).slice(0, 1)}
                                                    </Avatar>
                                                    <span className={styles.audioVoiceCardText}>
                                                        <span className={styles.audioVoiceCardName}>
                                                            {voice.name ?? "未命名音色"}
                                                            {active ? (
                                                                <CheckCircleFilledIcon
                                                                    className={styles.audioVoiceCardCheck}
                                                                    size={14}
                                                                />
                                                            ) : null}
                                                        </span>
                                                        <span className={styles.audioVoiceCardMeta}>
                                                            {voiceDescription(voice)}
                                                        </span>
                                                    </span>
                                                </button>
                                                <Button
                                                    aria-label={
                                                        playingId === voice.id
                                                            ? `停止试听${voice.name ?? ""}`
                                                            : `试听${voice.name ?? ""}`
                                                    }
                                                    className={styles.audioVoicePreview}
                                                    icon={
                                                        playingId === voice.id ? (
                                                            <PauseCircleIcon size={18} />
                                                        ) : (
                                                            <PlayCircleIcon size={18} />
                                                        )
                                                    }
                                                    loading={previewingId === voice.id}
                                                    onClick={() => void togglePreview(voice)}
                                                    shape="circle"
                                                    type="button"
                                                    variant="text"
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </section>

                        <section className={styles.audioAdvancedSection}>
                            <div className={styles.audioAdvancedSectionHeader}>
                                <h3 className={styles.audioAdvancedSectionTitle}>背景设定</h3>
                                <Tooltip content="描述说话场景、角色或风格，帮助模型生成更贴合的音色。">
                                    <span className={styles.audioAdvancedHelp}>
                                        <HelpCircleIcon size={14} />
                                    </span>
                                </Tooltip>
                            </div>
                            <Textarea
                                autosize={{ maxRows: 4, minRows: 3 }}
                                className={styles.audioBackgroundInput}
                                maxlength={200}
                                onChange={(value) => onChangeSettings({ backgroundPrompt: value })}
                                placeholder="自然语言描述说话场景、角色或风格"
                                value={settings.backgroundPrompt ?? ""}
                            />
                        </section>

                        <section className={styles.audioAdvancedSection}>
                            <h3 className={styles.audioAdvancedSectionTitle}>语种</h3>
                            <Select
                                className={styles.audioLanguageSelect}
                                clearable
                                onChange={(value) =>
                                    onChangeSettings({
                                        language: typeof value === "string" && value ? value : undefined,
                                    })
                                }
                                options={displayLanguageOptions}
                                placeholder="请选择"
                                value={normalizeVoiceLanguage(settings.language)}
                            />
                        </section>

                        <div className={styles.audioAdvancedSettings}>
                            <ComposerAudioSettings
                                embedded
                                fields={["volume", "speed"]}
                                onChange={onChangeSettings}
                                value={settings}
                            />
                        </div>
                    </div>
                ) : (
                    <div className={styles.audioAdvancedBody}>
                        <ComposerAudioVoiceClone
                            language={settings.language}
                            modelId={modelId}
                            onCreated={(voice) => void handleCreated(voice)}
                        />
                    </div>
                )}

                <audio
                    aria-hidden
                    className={styles.audioPreviewElement}
                    onEnded={() => setPlayingId(undefined)}
                    ref={audioRef}
                />
            </div>
        </GlobalDialog>
    );
}
