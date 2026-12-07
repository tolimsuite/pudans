import { useEffect, useRef, useState } from "react";

import { DeleteIcon, MicrophoneIcon, UploadIcon } from "tdesign-icons-react";
import { Button, Input } from "tdesign-react";

import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { type VoiceProfile, createVoice } from "@/modules/_workspace/_console/modules/dans/composables/_dans";
import { defaultVoicePreviewText } from "@/modules/_workspace/_console/modules/dans/voice-library/composables/_voice-language";
import { uploadWorkspaceAssets } from "@/modules/_workspace/_index/composables/_workspace-assets";

import styles from "../../styles/floating-chat-composer.module.css";
import { convertRecordingToWav, readAudioFileDuration } from "./composer-audio-wav";

const AUDIO_FILE_EXTENSIONS = [".wav", ".mp3", ".m4a"] as const;
const AUDIO_FILE_MAX_BYTES = 10 * 1024 * 1024;
const AUDIO_FILE_ACCEPT = AUDIO_FILE_EXTENSIONS.join(",");
const RECORDING_MIN_SECONDS = 10;
const RECORDING_MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"] as const;

type ComposerAudioVoiceCloneProps = {
    language?: string;
    modelId?: string;
    onCreated: (voice: VoiceProfile) => void;
};

function formatDuration(seconds: number): string {
    return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function formatFileSize(size: number): string {
    if (size >= 1024 * 1024) {
        return `${(size / (1024 * 1024)).toFixed(1)} MB`;
    }

    return `${Math.max(1, Math.round(size / 1024))} KB`;
}

function audioFileError(file: File): string | undefined {
    const extension = `.${file.name.split(".").pop()?.toLowerCase() ?? ""}`;

    if (!AUDIO_FILE_EXTENSIONS.includes(extension as (typeof AUDIO_FILE_EXTENSIONS)[number])) {
        return "仅支持 wav、mp3 或 m4a 音频文件。";
    }
    if (file.size > AUDIO_FILE_MAX_BYTES) {
        return "音频文件不能超过 10 MB。";
    }

    return undefined;
}

export function ComposerAudioVoiceClone({ language, modelId, onCreated }: ComposerAudioVoiceCloneProps) {
    const prompt = useMessagePrompt();
    const inputRef = useRef<HTMLInputElement>(null);
    const recorderRef = useRef<MediaRecorder | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const timerRef = useRef<number | undefined>(undefined);
    const startedAtRef = useRef(0);
    const disposedRef = useRef(false);
    const [name, setName] = useState("");
    const [sample, setSample] = useState<File>();
    const [recording, setRecording] = useState(false);
    const [recordingSeconds, setRecordingSeconds] = useState(0);
    const [submitting, setSubmitting] = useState(false);

    const clearTimer = () => {
        if (timerRef.current !== undefined) {
            window.clearInterval(timerRef.current);
            timerRef.current = undefined;
        }
    };

    const stopStream = () => {
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
    };

    const stopRecording = () => {
        clearTimer();
        setRecording(false);
        const recorder = recorderRef.current;

        if (recorder && recorder.state !== "inactive") {
            recorder.stop();
        }
        stopStream();
    };

    const applyRecording = async (blob: Blob) => {
        try {
            const converted = await convertRecordingToWav(blob, `voice-sample-${Date.now()}.wav`);

            if (disposedRef.current) {
                return;
            }
            if (converted.durationSeconds < RECORDING_MIN_SECONDS) {
                setRecordingSeconds(0);
                prompt.warning({ content: `录音太短，请至少录制 ${RECORDING_MIN_SECONDS} 秒。` });
                return;
            }
            setRecordingSeconds(Math.round(converted.durationSeconds));
            setSample(converted.file);
        } catch {
            if (disposedRef.current) {
                return;
            }
            setRecordingSeconds(0);
            prompt.error({ content: "当前浏览器无法将录音转为 WAV，请上传 wav/mp3/m4a" });
        }
    };

    const startRecording = async () => {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
            prompt.warning({ content: "当前浏览器不支持实时录音，请改用上传音频。" });
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            streamRef.current = stream;
            const mimeType = RECORDING_MIME_TYPES.find((item) => MediaRecorder.isTypeSupported(item));
            const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

            recorderRef.current = recorder;
            chunksRef.current = [];
            startedAtRef.current = Date.now();
            recorder.ondataavailable = (event) => {
                if (event.data.size > 0) {
                    chunksRef.current.push(event.data);
                }
            };
            recorder.onstop = () => {
                const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });

                if (!disposedRef.current) {
                    void applyRecording(blob);
                }
            };
            recorder.start(250);
            setSample(undefined);
            setRecordingSeconds(0);
            setRecording(true);
            timerRef.current = window.setInterval(() => {
                setRecordingSeconds(Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000)));
            }, 500);
        } catch (error) {
            stopStream();
            prompt.error({
                content: consoleErrorMessage(error, "无法访问麦克风，请检查浏览器权限后重试。"),
            });
        }
    };

    const selectFile = async (file: File | undefined) => {
        if (!file) {
            return;
        }
        const error = audioFileError(file);

        if (error) {
            prompt.warning({ content: error });
            return;
        }
        try {
            const durationSeconds = await readAudioFileDuration(file);

            if (disposedRef.current) {
                return;
            }
            if (durationSeconds < RECORDING_MIN_SECONDS) {
                prompt.warning({ content: `音频时长至少 ${RECORDING_MIN_SECONDS} 秒，请重新选择。` });
                return;
            }
            setRecordingSeconds(0);
            setSample(file);
        } catch {
            if (!disposedRef.current) {
                prompt.warning({ content: "无法读取音频时长，请重新选择音频。" });
            }
        }
    };

    const submit = async () => {
        const trimmedModelId = modelId?.trim();
        const trimmedName = name.trim();

        if (!trimmedModelId) {
            prompt.warning({ content: "请先选择音频模型" });
            return;
        }
        if (!sample) {
            prompt.warning({ content: "请先录制或上传音频样本。" });
            return;
        }
        if (!trimmedName) {
            prompt.warning({ content: "请输入音色名称。" });
            return;
        }

        setSubmitting(true);
        try {
            const [sourceAssetId] = await uploadWorkspaceAssets([sample], {
                module: "creation",
                source: "creation",
            });

            if (!sourceAssetId) {
                throw new Error("音频样本上传失败。");
            }
            const sampleText = language ? defaultVoicePreviewText(language) : "";
            const created = await createVoice({
                kind: "CLONED",
                metadata: {
                    providerModelId: trimmedModelId,
                    ...(language ? { language } : {}),
                    ...(sampleText ? { sampleText } : {}),
                },
                name: trimmedName,
                sourceAssetId,
            });

            prompt.success({ content: "音色创建成功，已加入音色库。" });
            setName("");
            setSample(undefined);
            setRecordingSeconds(0);
            onCreated(created);
        } catch (error) {
            prompt.error({
                content: consoleErrorMessage(error, "音色创建失败，请稍后重试。"),
            });
        } finally {
            setSubmitting(false);
        }
    };

    useEffect(
        () => () => {
            disposedRef.current = true;
            clearTimer();
            const recorder = recorderRef.current;

            if (recorder && recorder.state !== "inactive") {
                recorder.stop();
            }
            stopStream();
        },
        [],
    );

    return (
        <div className={styles.audioClone}>
            <section className={styles.audioCloneSection}>
                <h3 className={styles.audioAdvancedSectionTitle}>原始音色</h3>
                <div className={styles.audioCloneCard}>
                    <div className={styles.audioCloneCardHeader}>
                        <span className={styles.audioCloneIcon}>
                            <MicrophoneIcon size={18} />
                        </span>
                        <span className={styles.audioCloneCardText}>
                            <strong>实时录音</strong>
                            <small>录音时长建议 10-20 秒，请在浏览器提示中点击“允许”，以完成实时录音功能</small>
                        </span>
                    </div>
                    <Button
                        block
                        className={styles.audioCloneRecordButton}
                        onClick={() => (recording ? stopRecording() : void startRecording())}
                        theme={recording ? "danger" : "default"}
                        type="button"
                    >
                        {recording ? (
                            <span className={styles.audioCloneRecordContent}>
                                <span aria-hidden className={styles.audioCloneRecordingDot} />
                                停止录音 {formatDuration(recordingSeconds)}
                            </span>
                        ) : (
                            <span className={styles.audioCloneRecordContent}>
                                <MicrophoneIcon size={15} />
                                点击开始录音
                            </span>
                        )}
                    </Button>
                </div>

                <div className={styles.audioCloneCard}>
                    <button
                        className={styles.audioCloneUpload}
                        disabled={recording}
                        onClick={() => inputRef.current?.click()}
                        type="button"
                    >
                        <span className={styles.audioCloneIcon}>
                            <UploadIcon size={18} />
                        </span>
                        <span className={styles.audioCloneCardText}>
                            <strong>上传音频</strong>
                            <small>
                                wav/mp3/m4a，单/双声道，16KHz 及以上采样率，10s 以上（建议 10-20s），小于 10MB
                            </small>
                        </span>
                    </button>
                    <input
                        accept={AUDIO_FILE_ACCEPT}
                        aria-label="上传音频样本"
                        className={styles.audioCloneFileInput}
                        onChange={(event) => {
                            void selectFile(event.target.files?.[0]);
                            event.target.value = "";
                        }}
                        ref={inputRef}
                        type="file"
                    />
                </div>
                {sample ? (
                    <div className={styles.audioCloneFile}>
                        <span className={styles.audioCloneFileName}>{sample.name}</span>
                        <span className={styles.audioCloneFileSize}>{formatFileSize(sample.size)}</span>
                        <Button
                            aria-label="移除音频样本"
                            icon={<DeleteIcon size={15} />}
                            onClick={() => setSample(undefined)}
                            shape="circle"
                            size="small"
                            type="button"
                            variant="text"
                        />
                    </div>
                ) : null}
            </section>

            <section className={styles.audioCloneSection}>
                <span className={styles.audioAdvancedSectionTitle}>设置音色名</span>
                <div className={styles.audioCloneNameField}>
                    <Input
                        maxlength={16}
                        onChange={(value) => setName(value)}
                        placeholder="请输入音色名"
                        value={name}
                    />
                    <span>{name.length} / 16</span>
                </div>
            </section>

            <Button
                block
                className={styles.audioCloneSubmit}
                disabled={!sample || !name.trim()}
                loading={submitting}
                onClick={() => void submit()}
                theme="primary"
                type="button"
            >
                创建音色
            </Button>
        </div>
    );
}
