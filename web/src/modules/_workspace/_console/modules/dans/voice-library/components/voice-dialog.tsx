"use client";

import { useEffect, useRef, useState } from "react";

import { DeleteIcon, PauseIcon, PlayIcon, UploadIcon } from "tdesign-icons-react";
import {
    Button,
    Form,
    Input,
    MessagePlugin,
    Progress,
    RadioGroup,
    Select,
    Textarea,
    Upload,
    type UploadFile,
} from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatBytes } from "@/modules/_workspace/_console/composables/_format";
import { IdentityDialogFooter } from "@/modules/_workspace/_console/modules/identity/components/identity-dialog-footer";
import { readAudioFileDuration } from "@/modules/_workspace/_index/components/floating-chat-composer/composer-audio-wav";
import { uploadWorkspaceAssets } from "@/modules/_workspace/_index/composables/_workspace-assets";

import {
    type VoiceProfile,
    type VoiceProfileCreateInput,
    type VoiceProfileUpdateInput,
    createVoice,
    updateManagedVoice,
    updateVoice,
} from "../../composables/_dans";
import {
    defaultVoicePreviewText,
    normalizeVoiceLanguage,
    supportsVoiceLanguage,
    voiceLanguageOptions,
} from "../composables/_voice-language";
import { voiceInstruction, voiceMetaText } from "../composables/_voice-meta";

type VoiceDialogProps = {
    mode?: "manage" | "user";
    onClose: () => void;
    onSaved: () => void;
    voice?: VoiceProfile;
};

type VoiceFormValues = {
    designPrompt?: string;
    instruction?: string;
    language?: string;
    name?: string;
    sampleText?: string;
};

type VoiceSample = {
    duration: number;
    file: File;
    url: string;
};

const KIND_OPTIONS = [
    { label: "克隆音色", value: "CLONED" },
    { label: "设计音色", value: "DESIGNED" },
];

const AUDIO_FILE_EXTENSIONS = [".mp3", ".wav"] as const;
const AUDIO_FILE_MAX_BYTES = 10 * 1024 * 1024;
const AUDIO_DURATION_MIN_SECONDS = 10;
const AUDIO_DURATION_MAX_SECONDS = 30;
const EMPTY_UPLOAD_FILES: UploadFile[] = [];

// 仅合并用户填写的元数据，保留编辑前已有的后端字段。
function metadataOf(values: VoiceFormValues, voice?: VoiceProfile, durationMs?: number): Record<string, unknown> {
    const metadata: Record<string, unknown> = { ...(voice?.metadata ?? {}) };
    setMetadataText(metadata, "language", values.language);
    setMetadataText(metadata, "instruction", values.instruction);
    setMetadataText(metadata, "sampleText", values.sampleText);
    delete metadata.gender;
    delete metadata.style;
    if (durationMs && durationMs > 0) {
        metadata.durationMs = durationMs;
    }

    return metadata;
}

// 空值同时清理旧元数据，确保编辑时清空字段能真正生效。
function setMetadataText(metadata: Record<string, unknown>, key: string, value?: string): void {
    const text = value?.trim();
    if (text) {
        metadata[key] = text;
    } else {
        delete metadata[key];
    }
}

function validateVoiceForm(
    values: VoiceFormValues,
    kind: string,
    sample: VoiceSample | undefined,
    editing: boolean,
): string | undefined {
    if (!values.name?.trim()) {
        return "请输入音色名称。";
    }
    if (!values.language?.trim()) {
        return "请选择语言。";
    }
    if (!supportsVoiceLanguage(kind, values.language)) {
        return kind === "DESIGNED" ? "音色设计目前仅支持中文和英文。" : "请选择支持的语言。";
    }
    if (kind === "CLONED" && !editing && !sample) {
        return "请上传音频样本。";
    }
    if (kind === "DESIGNED" && !values.designPrompt?.trim()) {
        return "请填写音色设计描述。";
    }

    return undefined;
}

function audioFileExtension(file: File): string {
    const index = file.name.lastIndexOf(".");

    return index >= 0 ? file.name.slice(index).toLowerCase() : "";
}

function formatPlaybackTime(seconds: number): string {
    const totalSeconds = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(totalSeconds / 60);

    return `${String(minutes).padStart(2, "0")}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

// 新建与编辑复用同一表单，按音色类型联动样本与描述字段。
export function VoiceDialog({ mode = "manage", onClose, onSaved, voice }: VoiceDialogProps) {
    const prompt = useMessagePrompt();
    const [form] = Form.useForm();
    const initialKind = voice?.kind ?? "DESIGNED";
    const requestedLanguage = normalizeVoiceLanguage(voiceMetaText(voice, "language")) ?? "zh";
    const initialLanguage = supportsVoiceLanguage(initialKind, requestedLanguage) ? requestedLanguage : "zh";
    const watchedLanguage = Form.useWatch("language", form) as string | undefined;
    const previousLanguageRef = useRef<string | undefined>(initialLanguage);
    const [kind, setKind] = useState<string>(initialKind);
    const [pending, setPending] = useState(false);
    const [sample, setSample] = useState<VoiceSample>();
    const [playing, setPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const audioRef = useRef<HTMLAudioElement>(null);
    const sampleUrlRef = useRef<string | undefined>(undefined);
    const mountedRef = useRef(true);
    const editing = Boolean(voice);
    const progressPercent =
        sample && sample.duration > 0 ? Math.min(100, Math.round((currentTime / sample.duration) * 100)) : 0;

    // 切换语言时只替换仍为默认值的试听文案，保留用户手动内容。
    useEffect(() => {
        const previousLanguage = previousLanguageRef.current;
        previousLanguageRef.current = watchedLanguage;
        if (!watchedLanguage || watchedLanguage === previousLanguage) {
            return;
        }
        const currentSampleText = String(form.getFieldValue("sampleText") ?? "").trim();
        if (currentSampleText && currentSampleText !== defaultVoicePreviewText(previousLanguage)) {
            return;
        }
        form.setFieldsValue({ sampleText: defaultVoicePreviewText(watchedLanguage) });
    }, [form, watchedLanguage]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            if (sampleUrlRef.current) {
                URL.revokeObjectURL(sampleUrlRef.current);
                sampleUrlRef.current = undefined;
            }
        };
    }, []);

    const revokeSampleUrl = () => {
        if (sampleUrlRef.current) {
            URL.revokeObjectURL(sampleUrlRef.current);
            sampleUrlRef.current = undefined;
        }
    };

    // 选中新文件时先释放旧地址，避免对象 URL 泄漏。
    const replaceSample = (file: File, duration: number) => {
        audioRef.current?.pause();
        revokeSampleUrl();
        const url = URL.createObjectURL(file);
        sampleUrlRef.current = url;
        setSample({ duration, file, url });
        setPlaying(false);
        setCurrentTime(0);
    };

    const removeSample = () => {
        audioRef.current?.pause();
        revokeSampleUrl();
        setSample(undefined);
        setPlaying(false);
        setCurrentTime(0);
    };

    const disposeSample = () => {
        audioRef.current?.pause();
        revokeSampleUrl();
    };

    // 上传前校验真实扩展名、大小与媒体时长，通过后才写入本地样本状态。
    const validateUpload = async (uploadFile: UploadFile): Promise<boolean> => {
        const file = uploadFile.raw;
        if (!file) {
            void MessagePlugin.warning({ content: "无法读取音频文件，请重新选择。" });
            return false;
        }
        if (editing) {
            void MessagePlugin.warning({ content: "编辑模式暂不支持替换音频样本，请新建克隆音色" });
            return false;
        }
        if (!AUDIO_FILE_EXTENSIONS.includes(audioFileExtension(file) as (typeof AUDIO_FILE_EXTENSIONS)[number])) {
            void MessagePlugin.warning({ content: "仅支持 mp3、wav 格式的音频文件。" });
            return false;
        }
        if (file.size < 1) {
            void MessagePlugin.warning({ content: "音频文件为空，请重新选择。" });
            return false;
        }
        if (file.size > AUDIO_FILE_MAX_BYTES) {
            void MessagePlugin.warning({ content: "音频文件不能超过 10 MB。" });
            return false;
        }
        try {
            const duration = await readAudioFileDuration(file);
            if (!mountedRef.current) {
                return false;
            }
            if (duration < AUDIO_DURATION_MIN_SECONDS || duration > AUDIO_DURATION_MAX_SECONDS) {
                void MessagePlugin.warning({ content: "请上传 10-30 秒清晰的参考音频。" });
                return false;
            }
            replaceSample(file, duration);
            return true;
        } catch {
            if (mountedRef.current) {
                void MessagePlugin.warning({ content: "无法读取音频时长，请重新选择音频。" });
            }
            return false;
        }
    };

    const changeKind = (value: string | number | boolean) => {
        const nextKind = String(value);
        setKind(nextKind);
        if (!supportsVoiceLanguage(nextKind, form.getFieldValue("language") as string | undefined)) {
            form.setFieldsValue({ language: "zh" });
        }
        if (nextKind !== "CLONED") {
            removeSample();
        }
    };

    const togglePlayback = async () => {
        const audio = audioRef.current;
        if (!audio) {
            return;
        }
        if (!audio.paused) {
            audio.pause();
            return;
        }
        try {
            await audio.play();
        } catch (error) {
            if (mountedRef.current) {
                prompt.error({ content: consoleErrorMessage(error, "音频播放失败，请重新选择音频。") });
            }
        }
    };

    const submit = async (values: VoiceFormValues) => {
        const name = values.name?.trim();
        if (!name) {
            return;
        }
        const currentSample = sample;
        if (!editing && kind === "CLONED" && !currentSample) {
            void MessagePlugin.warning({ content: "请上传音频样本。" });
            return;
        }

        const metadata = metadataOf(
            values,
            voice,
            kind === "CLONED" && currentSample ? Math.round(currentSample.duration * 1000) : undefined,
        );
        setPending(true);
        try {
            if (voice) {
                const input: VoiceProfileUpdateInput = {
                    designPrompt: values.designPrompt?.trim() ?? "",
                    metadata,
                    name,
                };
                if (mode === "user") {
                    await updateVoice(voice.id, input);
                } else {
                    await updateManagedVoice(voice.id, input);
                }
                prompt.success({ content: "音色已更新。" });
            } else if (kind === "CLONED") {
                if (!currentSample) {
                    throw new Error("音频样本上传失败。");
                }
                const [sourceAssetId] = await uploadWorkspaceAssets([currentSample.file], {
                    module: "creation",
                    source: "creation",
                });
                if (!sourceAssetId) {
                    throw new Error("音频样本上传失败。");
                }
                const input: VoiceProfileCreateInput = {
                    kind: "CLONED",
                    metadata,
                    name,
                    sourceAssetId,
                };
                await createVoice(input);
                prompt.success({ content: "音色已创建。" });
            } else {
                const input: VoiceProfileCreateInput = {
                    designPrompt: values.designPrompt?.trim() || undefined,
                    kind: "DESIGNED",
                    metadata,
                    name,
                };
                await createVoice(input);
                prompt.success({ content: "音色已创建。" });
            }
            disposeSample();
            onSaved();
            onClose();
        } catch (error) {
            prompt.error({
                content: consoleErrorMessage(error, editing ? "音色更新失败。" : "音色创建失败。"),
            });
        } finally {
            setPending(false);
        }
    };

    // 提交期间拒绝关闭，避免请求未完成时让用户误以为已保存。
    const close = () => {
        if (!pending) {
            disposeSample();
            onClose();
        }
    };

    return (
        <GlobalDialog
            confirmLoading={pending}
            footer={
                <IdentityDialogFooter
                    onCancel={close}
                    onSubmit={() => form.submit()}
                    pending={pending}
                    submitLabel={editing ? "保存" : "创建"}
                />
            }
            onClose={close}
            open
            title={editing ? "编辑音色" : "新建音色"}
            width={720}
        >
            <Form
                form={form}
                initialData={{
                    designPrompt: voice?.designPrompt ?? "",
                    instruction: voiceInstruction(voice) ?? "",
                    language: initialLanguage,
                    name: voice?.name ?? "",
                    sampleText: voiceMetaText(voice, "sampleText") ?? defaultVoicePreviewText(initialLanguage),
                }}
                labelAlign="top"
                layout="vertical"
                onSubmit={({ validateResult }) => {
                    const values = form.getFieldsValue(true) as VoiceFormValues;
                    const error = validateVoiceForm(values, kind, sample, editing);
                    if (error) {
                        void MessagePlugin.warning({ content: error });
                        return;
                    }
                    if (validateResult !== true) {
                        return;
                    }
                    void submit(values);
                }}
            >
                <div className="grid gap-x-4 md:grid-cols-2">
                    <Form.FormItem
                        label="音色名称"
                        name="name"
                        rules={[
                            { message: "请输入音色名称。", required: true, whitespace: true },
                            { message: "音色名称不能超过 255 个字符。", max: 255 },
                        ]}
                    >
                        <Input maxlength={255} placeholder="例如 清晨电台" />
                    </Form.FormItem>
                    <Form.FormItem label="音色类型">
                        {editing && !["CLONED", "DESIGNED"].includes(kind) ? (
                            <Input disabled value={kind === "SYSTEM" ? "系统音色" : kind} />
                        ) : (
                            <RadioGroup
                                disabled={editing}
                                onChange={changeKind}
                                options={KIND_OPTIONS}
                                theme="button"
                                value={kind}
                                variant="default-filled"
                            />
                        )}
                    </Form.FormItem>
                </div>

                <Form.FormItem
                    help={
                        kind === "DESIGNED"
                            ? "音色设计目前仅支持中文和英文。"
                            : "中文方言由音频样本自动识别，其他语种按官方音色复刻能力提供。"
                    }
                    label="语言"
                    name="language"
                    rules={[{ message: "请选择语言。", required: true }]}
                >
                    <Select filterable options={voiceLanguageOptions(kind)} placeholder="请选择或搜索语言" />
                </Form.FormItem>

                <Form.FormItem
                    help="用自然语言描述语气、语速、情感或方言。"
                    label="声音风格/指令 (Instruction)"
                    name="instruction"
                >
                    <Textarea
                        autosize={{ maxRows: 6, minRows: 3 }}
                        maxlength={500}
                        placeholder="例如：用温柔的语气朗读，语速稍慢；或者：请用东北话，带有开心的情感。"
                    />
                </Form.FormItem>

                {kind === "CLONED" ? (
                    <>
                        <Form.FormItem label="音频样本">
                            {editing ? (
                                <div className="mb-2 flex min-w-0 flex-col gap-1 rounded-lg border border-[var(--td-border-level-1-color)] bg-[var(--td-bg-color-container-hover)] p-3">
                                    <span className="text-xs text-[var(--td-text-color-secondary)]">当前音频样本</span>
                                    <span className="truncate font-mono text-xs" title={voice?.sourceAssetId}>
                                        {voice?.sourceAssetId ?? "未关联音频样本"}
                                    </span>
                                </div>
                            ) : null}
                            <Upload
                                accept={AUDIO_FILE_EXTENSIONS.join(",")}
                                autoUpload={false}
                                beforeUpload={validateUpload}
                                disabled={pending}
                                files={EMPTY_UPLOAD_FILES}
                                fileListDisplay={() => null}
                                theme="custom"
                            >
                                <div className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg border border-dashed border-[var(--td-border-level-2-color)] px-4 py-3 text-left transition-colors hover:border-[var(--td-brand-color)]">
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--td-brand-color-light)] text-[var(--td-brand-color)]">
                                        <UploadIcon size={20} />
                                    </span>
                                    <div className="min-w-0">
                                        <div className="text-sm font-medium">
                                            {sample ? "重新选择音频样本" : "点击上传音频样本"}
                                        </div>
                                        <div className="mt-0.5 text-xs text-[var(--td-text-color-secondary)]">
                                            请上传 10-30 秒清晰的参考音频
                                        </div>
                                        <div className="mt-0.5 text-xs text-[var(--td-text-color-placeholder)]">
                                            仅支持 mp3/wav，文件大小不超过 10MB
                                        </div>
                                    </div>
                                </div>
                            </Upload>
                            {sample ? (
                                <div className="mt-2 flex min-w-0 items-center gap-3 rounded-lg border border-[var(--td-border-level-1-color)] bg-[var(--td-bg-color-container-hover)] p-3">
                                    <Button
                                        aria-label={playing ? "暂停试听" : "播放试听"}
                                        disabled={pending}
                                        icon={playing ? <PauseIcon /> : <PlayIcon />}
                                        onClick={() => void togglePlayback()}
                                        shape="circle"
                                        size="small"
                                        theme="primary"
                                        variant={playing ? "base" : "outline"}
                                    />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
                                            <span className="truncate font-medium" title={sample.file.name}>
                                                {sample.file.name}
                                            </span>
                                            <span className="shrink-0 text-[var(--td-text-color-placeholder)] tabular-nums">
                                                {formatPlaybackTime(currentTime)} /{" "}
                                                {formatPlaybackTime(sample.duration)}
                                            </span>
                                        </div>
                                        <Progress
                                            className="mt-1"
                                            label={false}
                                            percentage={progressPercent}
                                            theme="line"
                                        />
                                        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[var(--td-text-color-placeholder)]">
                                            <span>
                                                {formatBytes(sample.file.size)} · 时长 {Math.round(sample.duration)} 秒
                                            </span>
                                            <Button
                                                disabled={pending}
                                                icon={<DeleteIcon size={14} />}
                                                onClick={removeSample}
                                                size="small"
                                                variant="text"
                                            >
                                                移除
                                            </Button>
                                        </div>
                                    </div>
                                    <audio
                                        className="hidden"
                                        onEnded={() => {
                                            setPlaying(false);
                                            setCurrentTime(0);
                                        }}
                                        onPause={() => setPlaying(false)}
                                        onPlay={() => setPlaying(true)}
                                        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
                                        preload="metadata"
                                        ref={audioRef}
                                        src={sample.url}
                                    />
                                </div>
                            ) : null}
                        </Form.FormItem>
                    </>
                ) : null}

                {kind === "DESIGNED" ? (
                    <Form.FormItem
                        help="描述希望得到的音色特征、语气和使用场景。"
                        label="音色设计描述"
                        name="designPrompt"
                        rules={[{ message: "请填写音色设计描述。", required: true, whitespace: true }]}
                    >
                        <Textarea
                            autosize={{ maxRows: 6, minRows: 3 }}
                            placeholder="例如：低沉温和的男声，语速偏慢，适合深夜电台叙事"
                        />
                    </Form.FormItem>
                ) : null}

                <Form.FormItem
                    help="选择语言后会自动填入对应语言的默认文案，可自行修改。"
                    label="试听文案"
                    name="sampleText"
                >
                    <Input maxlength={500} placeholder="用于试听时展示的示例文本" />
                </Form.FormItem>
            </Form>
        </GlobalDialog>
    );
}
