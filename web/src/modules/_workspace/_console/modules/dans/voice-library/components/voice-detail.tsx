"use client";

import {
    AudioIcon,
    DeleteIcon,
    EditIcon,
    FolderIcon,
    PlayCircleIcon,
    PoweroffIcon,
    StopCircleIcon,
    TimeIcon,
} from "tdesign-icons-react";
import { Button, Tag } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { formatDateTime } from "@/modules/_workspace/_console/composables/_format";

import type { VoiceProfile } from "../../composables/_dans";
import { defaultVoicePreviewText, voiceLanguageLabel } from "../composables/_voice-language";
import {
    voiceInstruction,
    voiceKindLabel,
    voiceMetaNumber,
    voiceMetaText,
    voiceOwnerLabel,
    voiceProviderLabel,
    voiceStatusMeta,
    voiceSummary,
    voiceVisibilityLabel,
} from "../composables/_voice-meta";

type VoiceDetailProps = {
    canArchive: boolean;
    canDelete: boolean;
    canEdit: boolean;
    onArchive?: () => void;
    onClose: () => void;
    onDelete?: () => void;
    onDisable?: () => void;
    onEdit: () => void;
    onPlay: () => void;
    onPublish?: () => void;
    pending: boolean;
    playing: boolean;
    voice: VoiceProfile;
};

// 详情弹窗沿用列表的试听与管理动作，保持操作结果一致。
export function VoiceDetail({
    canArchive,
    canDelete,
    canEdit,
    onArchive,
    onClose,
    onDelete,
    onDisable,
    onEdit,
    onPlay,
    onPublish,
    pending,
    playing,
    voice,
}: VoiceDetailProps) {
    const status = voiceStatusMeta(voice.status);
    const voiceLanguage = voiceMetaText(voice, "language");
    const language = voiceLanguageLabel(voiceLanguage);
    const instruction = voiceInstruction(voice);
    const sampleText = voiceMetaText(voice, "sampleText") ?? (defaultVoicePreviewText(voiceLanguage) || undefined);
    const durationMs = voiceMetaNumber(voice, "durationMs");
    const durationSeconds = voiceMetaNumber(voice, "durationSeconds");
    const duration = durationMs ? Math.round(durationMs / 1000) : durationSeconds;
    // 试听入口复用列表规则，归档音色统一显示为暂无试听。
    const hasPreview = voice.status === "ACTIVE";
    const canPublish = voice.status === "ACTIVE" && voice.visibility !== "public";

    return (
        <GlobalDialog
            footer={
                <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button onClick={onClose} variant="outline">
                        关闭
                    </Button>
                    {canEdit ? (
                        <Button disabled={pending} icon={<EditIcon />} onClick={onEdit} variant="outline">
                            编辑
                        </Button>
                    ) : null}
                    {onPublish && canPublish ? (
                        <Button disabled={pending} icon={<PlayCircleIcon />} onClick={onPublish} theme="primary">
                            公开发布
                        </Button>
                    ) : null}
                    {onDisable && voice.status !== "DISABLED" && voice.status !== "ARCHIVED" ? (
                        <Button disabled={pending} icon={<PoweroffIcon />} onClick={onDisable} variant="outline">
                            停用
                        </Button>
                    ) : null}
                    {canArchive && onArchive ? (
                        <Button disabled={pending} icon={<FolderIcon />} onClick={onArchive} variant="outline">
                            归档
                        </Button>
                    ) : null}
                    {canDelete && onDelete ? (
                        <Button disabled={pending} icon={<DeleteIcon />} onClick={onDelete} theme="danger">
                            删除
                        </Button>
                    ) : null}
                </div>
            }
            onClose={onClose}
            open
            title="音色详情"
            width={760}
        >
            <div className="flex min-w-0 flex-col gap-4">
                <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--td-brand-color-light)] text-[var(--td-brand-color)]">
                        <AudioIcon size={24} />
                    </span>
                    <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <h3 className="m-0 truncate text-lg font-semibold">{voice.name ?? "未命名音色"}</h3>
                            <Tag theme={status.theme} variant="light">
                                {status.label}
                            </Tag>
                            <Tag theme="primary" variant="light">
                                {voiceVisibilityLabel(voice.visibility)}
                            </Tag>
                        </div>
                        <p className="m-0 mt-1 text-sm text-[var(--td-text-color-secondary)]">
                            {voiceKindLabel(voice.kind)} · {voiceOwnerLabel(voice.ownerId)}
                        </p>
                    </div>
                </div>

                <div className="flex min-w-0 flex-col gap-3 rounded-xl bg-[var(--td-bg-color-container-hover)] p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                        <div className="mb-1 flex items-center gap-2 text-sm font-medium">
                            <AudioIcon size={16} />
                            音色试听
                        </div>
                        <p className="m-0 line-clamp-2 text-sm text-[var(--td-text-color-secondary)]">
                            {sampleText ?? "暂无试听文案。"}
                        </p>
                        {duration ? (
                            <span className="mt-1 inline-flex items-center gap-1 text-xs text-[var(--td-text-color-placeholder)]">
                                <TimeIcon size={13} />约 {duration} 秒
                            </span>
                        ) : null}
                    </div>
                    <Button
                        disabled={!hasPreview}
                        icon={playing ? <StopCircleIcon /> : <PlayCircleIcon />}
                        onClick={onPlay}
                        theme="primary"
                        variant={playing ? "base" : "outline"}
                    >
                        {playing ? "停止试听" : hasPreview ? "试听" : "暂无试听"}
                    </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                    <DetailItem label="厂商" value={voiceProviderLabel(voice.provider)} />
                    <DetailItem label="厂商模型" mono value={voice.providerModelId} />
                    <DetailItem label="语言" value={language} />
                    <DetailItem label="声音指令" value={instruction} />
                    <DetailItem label="音色 ID" mono value={voice.id} />
                    <DetailItem label="创建时间" value={formatDateTime(voice.createdAt)} />
                    <DetailItem label="更新时间" value={formatDateTime(voice.updatedAt)} />
                    <DetailItem label="审核时间" value={formatDateTime(voice.verifiedAt)} />
                    <DetailItem label="音频样本" mono value={voice.sourceAssetId} />
                </div>

                <div className="rounded-xl border border-[var(--td-border-level-1-color)] p-4">
                    <div className="mb-1 text-sm font-medium">音色说明</div>
                    <p className="m-0 text-sm text-[var(--td-text-color-secondary)]">{voiceSummary(voice)}</p>
                    {voice.designPrompt && voice.kind !== "DESIGNED" ? (
                        <p className="m-0 mt-2 text-sm text-[var(--td-text-color-secondary)]">{voice.designPrompt}</p>
                    ) : null}
                </div>
            </div>
        </GlobalDialog>
    );
}

// 详情字段统一空值占位，避免缺失信息破坏两列对齐。
function DetailItem({ label, mono = false, value }: { label: string; mono?: boolean; value?: string }) {
    return (
        <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs text-[var(--td-text-color-secondary)]">{label}</span>
            <span className={mono ? "truncate font-mono text-xs" : "truncate text-sm"} title={value}>
                {value?.trim() || "—"}
            </span>
        </div>
    );
}
