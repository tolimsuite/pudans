"use client";

import type { MouseEvent } from "react";

import {
    AudioIcon,
    DeleteIcon,
    EditIcon,
    FolderIcon,
    MoreIcon,
    PlayCircleIcon,
    PoweroffIcon,
    StopCircleIcon,
} from "tdesign-icons-react";
import { Button, Card, Dropdown, Tag } from "tdesign-react";
import type { DropdownOption } from "tdesign-react";

import { formatDateTime } from "../../../../composables/_format";
import type { VoiceProfile } from "../../composables/_dans";
import { voiceLanguageLabel } from "../composables/_voice-language";
import {
    voiceInstruction,
    voiceKindLabel,
    voiceMetaText,
    voiceOwnerLabel,
    voicePreviewUrl,
    voiceProviderLabel,
    voiceStatusMeta,
    voiceSummary,
    voiceVisibilityLabel,
} from "../composables/_voice-meta";

type VoiceCardProps = {
    canArchive: boolean;
    canDelete: boolean;
    canDisable: boolean;
    canEdit: boolean;
    canPublish: boolean;
    onArchive?: () => void;
    onDelete?: () => void;
    onDisable?: () => void;
    onEdit?: () => void;
    onOpen: () => void;
    onPlay: () => void;
    onPublish?: () => void;
    playing: boolean;
    voice: VoiceProfile;
};

// 卡片集中呈现音色摘要，并按管理权限收敛操作入口。
export function VoiceCard({
    canArchive,
    canDelete,
    canDisable,
    canEdit,
    canPublish,
    onArchive,
    onDelete,
    onDisable,
    onEdit,
    onOpen,
    onPlay,
    onPublish,
    playing,
    voice,
}: VoiceCardProps) {
    const status = voiceStatusMeta(voice.status);
    const language = voiceLanguageLabel(voiceMetaText(voice, "language")) ?? "未标注语言";
    const instruction = voiceInstruction(voice) ?? voiceKindLabel(voice.kind);
    // 归档音色仅保留资料，不展示无效的试听入口。
    const canPreview = Boolean(voicePreviewUrl(voice));
    const actions: DropdownOption[] = [
        ...(canPreview
            ? [{ content: playing ? "停止试听" : "试听音色", prefixIcon: <AudioIcon size={16} />, value: "play" }]
            : []),
        ...(canEdit && onEdit ? [{ content: "编辑音色", prefixIcon: <EditIcon size={16} />, value: "edit" }] : []),
        ...(canPublish && onPublish
            ? [{ content: "公开发布", prefixIcon: <PlayCircleIcon size={16} />, value: "publish" }]
            : []),
        ...(canDisable && onDisable
            ? [{ content: "停用音色", prefixIcon: <PoweroffIcon size={16} />, value: "disable" }]
            : []),
        ...(canArchive && onArchive
            ? [
                  {
                      content: "归档音色",
                      prefixIcon: <FolderIcon size={16} />,
                      theme: "error" as const,
                      value: "archive",
                  },
              ]
            : []),
        ...(canDelete && onDelete
            ? [
                  {
                      content: "删除音色",
                      prefixIcon: <DeleteIcon size={16} />,
                      theme: "error" as const,
                      value: "delete",
                  },
              ]
            : []),
    ];
    // 操作按钮需阻断冒泡，避免点击菜单时误打开详情。
    const runAction = (event: MouseEvent, action: () => void) => {
        event.stopPropagation();
        action();
    };

    return (
        <Card bordered className="h-full min-w-0 transition-colors hover:border-[var(--td-brand-color)]">
            <article className="flex h-full min-w-0 flex-col gap-4">
                <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--td-brand-color-light)] text-[var(--td-brand-color)]">
                        <AudioIcon size={22} />
                    </span>
                    <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-start justify-between gap-2">
                            <div className="min-w-0">
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                    <h3 className="m-0 truncate text-base font-semibold" title={voice.name}>
                                        {voice.name ?? "未命名音色"}
                                    </h3>
                                    <Tag theme={status.theme} variant="light">
                                        {status.label}
                                    </Tag>
                                </div>
                                <p className="m-0 mt-1 truncate text-xs text-[var(--td-text-color-secondary)]">
                                    {voiceKindLabel(voice.kind)} · {voiceOwnerLabel(voice.ownerId)}
                                </p>
                            </div>
                            {actions.length > 0 ? (
                                <Dropdown
                                    onClick={(item) => {
                                        if (item.value === "play") {
                                            onPlay();
                                        } else if (item.value === "edit") {
                                            onEdit?.();
                                        } else if (item.value === "publish") {
                                            onPublish?.();
                                        } else if (item.value === "disable") {
                                            onDisable?.();
                                        } else if (item.value === "archive") {
                                            onArchive?.();
                                        } else if (item.value === "delete") {
                                            onDelete?.();
                                        }
                                    }}
                                    options={actions}
                                    placement="bottom-right"
                                    trigger="click"
                                >
                                    <Button
                                        aria-label={`${voice.name ?? voice.id} 的音色操作`}
                                        icon={<MoreIcon />}
                                        onClick={(event) => event.stopPropagation()}
                                        shape="square"
                                        size="small"
                                        variant="text"
                                    />
                                </Dropdown>
                            ) : null}
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    <Tag theme="primary" variant="light">
                        {voiceVisibilityLabel(voice.visibility)}
                    </Tag>
                    <Tag variant="outline">{voiceProviderLabel(voice.provider)}</Tag>
                    {language ? <Tag variant="outline">{language}</Tag> : null}
                </div>

                <p className="m-0 line-clamp-2 min-h-10 text-sm text-[var(--td-text-color-secondary)]">
                    {voiceSummary(voice)}
                </p>

                <div className="grid grid-cols-2 gap-3 border-y border-[var(--td-border-level-1-color)] py-3 text-sm">
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-[11px] text-[var(--td-text-color-secondary)]">声音指令</span>
                        <span className="truncate" title={instruction}>
                            {instruction}
                        </span>
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-[11px] text-[var(--td-text-color-secondary)]">厂商模型</span>
                        <span className="truncate font-mono text-xs" title={voice.providerModelId}>
                            {voice.providerModelId ?? "—"}
                        </span>
                    </div>
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--td-border-level-1-color)] pt-3">
                    <span className="text-xs text-[var(--td-text-color-placeholder)]">
                        更新于 {formatDateTime(voice.updatedAt)}
                    </span>
                    <div className="flex items-center gap-1">
                        {canPreview ? (
                            <Button
                                icon={playing ? <StopCircleIcon /> : <PlayCircleIcon />}
                                onClick={(event) => runAction(event, onPlay)}
                                size="small"
                                variant="text"
                            >
                                {playing ? "停止" : "试听"}
                            </Button>
                        ) : null}
                        <Button onClick={(event) => runAction(event, onOpen)} size="small" variant="text">
                            查看详情
                        </Button>
                    </div>
                </div>
            </article>
        </Card>
    );
}
