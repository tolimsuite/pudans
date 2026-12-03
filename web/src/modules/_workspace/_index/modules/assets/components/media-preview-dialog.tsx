"use client";

import { useState } from "react";

import Image from "next/image";
import { useRouter } from "next/navigation";

import {
    DeleteIcon,
    DownloadIcon,
    Edit1Icon,
    HistoryIcon,
    ImageSearchIcon,
    LinkIcon,
    MoreIcon,
} from "tdesign-icons-react";
import { Button, Dropdown, type DropdownOption, Space, Tag } from "tdesign-react";

import { GlobalDialog, confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatBytes, formatDateTime, formatElapsedTime } from "@/modules/_workspace/_console/composables/_format";
import type { WorkspaceAsset } from "@/modules/_workspace/_index/composables/_workspace-assets";
import { INDEX_PAGE_KEYS, indexGenerationHref, indexPageHref } from "@/routes/(_workspace)/(_index)/paths";
import { setCreationReference } from "@/stores/_workspace/creation-reference-store";

import { ExploreKindIcon } from "../../explore/components/explore-kind-icon";
import { useWorkspaceAssetUrl } from "../composables/_asset-url";
import {
    assetKindLabel,
    assetMetadataText,
    assetSourceLabel,
    fetchWorkspaceAssetFile,
} from "../composables/_library-data";
import styles from "../styles/assets-view.module.css";

type MediaPreviewDialogProps = {
    asset: WorkspaceAsset;
    downloading?: boolean;
    modelLabel?: string;
    onClose: () => void;
    onDelete?: (asset: WorkspaceAsset) => void;
    onDownload?: (asset: WorkspaceAsset) => void;
    onRename?: (asset: WorkspaceAsset) => void;
};

type MeasuredMedia = {
    durationMs?: number;
    height: number;
    width: number;
};

export function MediaPreviewDialog({
    asset,
    downloading = false,
    modelLabel,
    onClose,
    onDelete,
    onDownload,
    onRename,
}: MediaPreviewDialogProps) {
    const router = useRouter();
    const promptApi = useMessagePrompt();
    const fileUrl = useWorkspaceAssetUrl(asset.storageFileId);
    const [creating, setCreating] = useState(false);
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const [measured, setMeasured] = useState<MeasuredMedia>();
    const isVideo = asset.kind === "video";
    const title = asset.name?.trim() || `未命名${assetKindLabel(asset.kind)}`;
    const coverUrl = assetMetadataText(asset, "previewUrl");
    const playbackUrl = assetMetadataText(asset, "playbackUrl") ?? fileUrl.data ?? null;
    const primaryImageUrl = coverUrl ?? fileUrl.data ?? null;
    const imageUrl = primaryImageUrl && failedUrl !== primaryImageUrl ? primaryImageUrl : null;
    const videoFailed = Boolean(playbackUrl) && failedUrl === playbackUrl;
    const model = modelLabel?.trim() || assetMetadataText(asset, "model");
    const modelId = assetMetadataText(asset, "modelId") ?? undefined;
    const ratio = assetMetadataText(asset, "ratio") ?? settingText(asset, "ratio");
    const resolution = assetMetadataText(asset, "resolution") ?? settingText(asset, "resolution");
    const settingDuration = settingNumber(asset, "duration");
    const measuredDurationMs = measured?.durationMs;
    const effectiveDurationMs =
        asset.durationMs ?? measuredDurationMs ?? (settingDuration ? settingDuration * 1000 : 0);
    const duration = effectiveDurationMs > 0 ? formatElapsedTime(effectiveDurationMs) : null;
    const dimensions =
        asset.width && asset.height
            ? `${asset.width} × ${asset.height}`
            : measured
              ? `${measured.width} × ${measured.height}`
              : null;
    const sourceLabel = assetSourceLabel(asset.source);
    const assetPrompt = asset.prompt?.trim();
    const tags = asset.tags ?? [];
    const creationKind = asset.kind === "image" || asset.kind === "video" ? asset.kind : null;
    const handleUseInCreation = async () => {
        if (!creationKind || creating) {
            return;
        }

        setCreating(true);
        try {
            const file = await fetchWorkspaceAssetFile(asset);
            const metadataDuration = Number(assetMetadataText(asset, "duration"));
            const durationSeconds =
                effectiveDurationMs > 0
                    ? Math.max(1, Math.round(effectiveDurationMs / 1000))
                    : settingDuration && settingDuration > 0
                      ? Math.round(settingDuration)
                      : Number.isFinite(metadataDuration) && metadataDuration > 0
                        ? Math.round(metadataDuration)
                        : undefined;

            setCreationReference({
                assetId: asset.id,
                audioEnabled: settingBoolean(asset, "audio") ?? undefined,
                file,
                key: `asset-reference-${asset.id}-${Date.now()}`,
                kind: creationKind,
                modelId,
                name: title,
                prompt: assetPrompt || undefined,
                settings: {
                    background: assetMetadataText(asset, "background") ?? settingText(asset, "background") ?? undefined,
                    duration: creationKind === "video" ? durationSeconds : undefined,
                    ratio: ratio ?? undefined,
                    resolution: resolution ?? undefined,
                },
            });
            promptApi.success({ content: `已将「${title}」作为参考素材带入创作。` });
            router.push(indexPageHref(INDEX_PAGE_KEYS.create));
        } catch (error) {
            promptApi.error({ content: consoleErrorMessage(error, "素材读取失败，无法带入创作。") });
        } finally {
            setCreating(false);
        }
    };
    const handleRename = () => {
        if (!onRename) {
            return;
        }

        onClose();
        onRename(asset);
    };
    const handleDelete = () => {
        if (!onDelete) {
            return;
        }

        onClose();
        onDelete(asset);
    };
    const manageOptions: DropdownOption[] = [];

    if (onRename) {
        manageOptions.push({
            content: "重命名",
            prefixIcon: <Edit1Icon />,
            value: "rename",
        });
    }
    if (onDelete) {
        manageOptions.push({
            content: "删除",
            prefixIcon: <DeleteIcon />,
            theme: "error",
            value: "delete",
        });
    }
    const handleManageAction = (item: DropdownOption) => {
        if (item.value === "rename") {
            handleRename();
            return;
        }
        if (item.value === "delete" && onDelete) {
            confirmGlobalDialog({
                confirmText: "删除",
                content: `删除「${title}」后将无法恢复。`,
                danger: true,
                onConfirm: handleDelete,
                title: "删除素材",
            });
        }
    };

    return (
        <GlobalDialog footer={false} onClose={onClose} open title="素材预览" width="min(1120px, calc(100vw - 32px))">
            <div className={styles.mediaDialogBody}>
                <div className={styles.mediaDialogStage}>
                    {isVideo ? (
                        playbackUrl && !videoFailed ? (
                            <video
                                autoPlay
                                className={styles.mediaDialogVideo}
                                controls
                                muted
                                onLoadedMetadata={(event) => {
                                    const { duration: videoDuration, videoHeight, videoWidth } = event.currentTarget;

                                    if (videoWidth > 0 && videoHeight > 0) {
                                        setMeasured({
                                            durationMs:
                                                Number.isFinite(videoDuration) && videoDuration > 0
                                                    ? Math.round(videoDuration * 1000)
                                                    : undefined,
                                            height: videoHeight,
                                            width: videoWidth,
                                        });
                                    }
                                }}
                                onError={() => setFailedUrl(playbackUrl ?? null)}
                                playsInline
                                poster={coverUrl ?? undefined}
                                src={playbackUrl}
                            />
                        ) : (
                            <span className={styles.mediaDialogFallback}>
                                <ExploreKindIcon kind="video" size={40} />
                                <span>视频暂时无法播放</span>
                            </span>
                        )
                    ) : imageUrl ? (
                        <Image
                            alt={title}
                            className={styles.mediaDialogImage}
                            height={asset.height || 900}
                            onLoad={(event) => {
                                const { naturalHeight, naturalWidth } = event.currentTarget;

                                if (naturalWidth > 0 && naturalHeight > 0) {
                                    setMeasured({ height: naturalHeight, width: naturalWidth });
                                }
                            }}
                            onError={() => setFailedUrl(imageUrl ?? null)}
                            src={imageUrl}
                            unoptimized
                            width={asset.width || 1600}
                        />
                    ) : (
                        <span className={styles.mediaDialogFallback}>
                            <ExploreKindIcon kind="image" size={40} />
                            <span>图片暂时无法加载</span>
                        </span>
                    )}
                </div>

                <div className={styles.mediaDialogSide}>
                    <div className={styles.mediaDialogHeading}>
                        <div className={styles.mediaDialogHeadingMain}>
                            <h2 className={styles.mediaDialogTitle}>{title}</h2>
                            <div className={styles.mediaDialogTags}>
                                <Tag size="small" variant="light">
                                    {sourceLabel}
                                </Tag>
                                <Tag size="small" theme="primary" variant="light">
                                    {assetKindLabel(asset.kind)}
                                </Tag>
                            </div>
                        </div>
                        {manageOptions.length > 0 ? (
                            <Dropdown
                                onClick={handleManageAction}
                                options={manageOptions}
                                placement="bottom-right"
                                trigger="click"
                            >
                                <Button
                                    aria-label="更多素材操作"
                                    icon={<MoreIcon />}
                                    shape="square"
                                    size="small"
                                    variant="text"
                                />
                            </Dropdown>
                        ) : null}
                    </div>

                    {asset.description?.trim() ? (
                        <p className={styles.mediaDialogDescription}>{asset.description.trim()}</p>
                    ) : null}

                    {creationKind || onDownload || playbackUrl || imageUrl ? (
                        <div className={styles.mediaDialogActions}>
                            {creationKind ? (
                                <Button
                                    block
                                    icon={<ImageSearchIcon />}
                                    loading={creating}
                                    onClick={() => void handleUseInCreation()}
                                    theme="primary"
                                >
                                    一键做同框
                                </Button>
                            ) : null}
                            {onDownload || playbackUrl || imageUrl ? (
                                <Space className={styles.mediaDialogActionRow} size="small">
                                    {onDownload ? (
                                        <Button
                                            block
                                            icon={<DownloadIcon />}
                                            loading={downloading}
                                            onClick={() => onDownload(asset)}
                                            size="small"
                                            variant="outline"
                                        >
                                            下载原文件
                                        </Button>
                                    ) : null}
                                    {playbackUrl || imageUrl ? (
                                        <Button
                                            block
                                            href={playbackUrl ?? imageUrl ?? "#"}
                                            icon={<LinkIcon />}
                                            rel="noreferrer"
                                            size="small"
                                            tag="a"
                                            target="_blank"
                                            variant="outline"
                                        >
                                            打开原文件
                                        </Button>
                                    ) : null}
                                </Space>
                            ) : null}
                        </div>
                    ) : null}

                    <section className={styles.mediaDialogSection}>
                        <h3 className={styles.mediaDialogSectionTitle}>Prompt</h3>
                        <p className={styles.mediaDialogPrompt}>
                            {assetPrompt ||
                                (asset.source === "upload"
                                    ? "用户上传素材，没有生成提示词。"
                                    : "该素材没有记录提示词。")}
                        </p>
                    </section>

                    <section className={styles.mediaDialogSection}>
                        <h3 className={styles.mediaDialogSectionTitle}>生成参数</h3>
                        <dl className={styles.mediaDialogParams}>
                            <div>
                                <dt>生成模型</dt>
                                <dd>{model ?? (asset.source === "upload" ? "用户上传" : "未记录")}</dd>
                            </div>
                            <div>
                                <dt>来源</dt>
                                <dd>{sourceLabel}</dd>
                            </div>
                            <div>
                                <dt>分辨率</dt>
                                <dd>{resolution ?? dimensions ?? "—"}</dd>
                            </div>
                            <div>
                                <dt>画幅</dt>
                                <dd>{ratio ?? "—"}</dd>
                            </div>
                            <div>
                                <dt>时长</dt>
                                <dd>{duration ?? "—"}</dd>
                            </div>
                            <div>
                                <dt>文件大小</dt>
                                <dd>{formatBytes(asset.size)}</dd>
                            </div>
                            <div>
                                <dt>创建时间</dt>
                                <dd>{formatDateTime(asset.createdAt)}</dd>
                            </div>
                        </dl>
                        {asset.generationTaskId ? (
                            <Button
                                className={styles.mediaDialogRecordLink}
                                icon={<HistoryIcon />}
                                onClick={() => router.push(indexGenerationHref(asset.generationTaskId ?? ""))}
                                size="small"
                                variant="text"
                            >
                                查看生成记录
                            </Button>
                        ) : null}
                    </section>

                    {tags.length > 0 ? (
                        <section className={styles.mediaDialogSection}>
                            <h3 className={styles.mediaDialogSectionTitle}>标签</h3>
                            <div className={styles.tagList}>
                                {tags.map((tag) => (
                                    <Tag key={tag} size="small" variant="light">
                                        {tag}
                                    </Tag>
                                ))}
                            </div>
                        </section>
                    ) : null}
                </div>
            </div>
        </GlobalDialog>
    );
}

// 设置字段可能由模型参数写入不同类型，只回传可展示的值。
function settingText(asset: WorkspaceAsset, key: string): string | null {
    const value: unknown = asset.settings?.[key];

    return typeof value === "string" && value.trim() ? value : null;
}

function settingNumber(asset: WorkspaceAsset, key: string): number | null {
    const value: unknown = asset.settings?.[key];

    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function settingBoolean(asset: WorkspaceAsset, key: string): boolean | null {
    const value: unknown = asset.settings?.[key];

    return typeof value === "boolean" ? value : null;
}
