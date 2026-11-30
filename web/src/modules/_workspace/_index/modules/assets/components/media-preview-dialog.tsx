"use client";

import { useState } from "react";

import Image from "next/image";
import { useRouter } from "next/navigation";

import { DeleteIcon, Edit1Icon, HistoryIcon, LinkIcon, StarIcon } from "tdesign-icons-react";
import { Button, Tag } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { formatBytes, formatDateTime, formatElapsedTime } from "@/modules/_workspace/_console/composables/_format";
import { AI_CHAT_TOOL_LABELS } from "@/modules/_workspace/_index/components/ai-chat-composer/chat-input-types";
import { saveDansComposerPrefill } from "@/modules/_workspace/_index/composables/_dans-prefill";
import type { WorkspaceAsset } from "@/modules/_workspace/_index/composables/_workspace-assets";
import { INDEX_PAGE_KEYS, indexGenerationHref, indexPageHref } from "@/routes/(_workspace)/(_index)/paths";

import { ExploreKindIcon } from "../../explore/components/explore-kind-icon";
import { useWorkspaceAssetUrl } from "../composables/_asset-url";
import {
    ASSET_MEDIA_FALLBACK_URL,
    assetKindLabel,
    assetMetadataText,
    assetSourceLabel,
} from "../composables/_library-data";
import styles from "../styles/assets-view.module.css";

type MediaPreviewDialogProps = {
    asset: WorkspaceAsset;
    onClose: () => void;
    onDelete?: (asset: WorkspaceAsset) => void;
    onRename?: (asset: WorkspaceAsset) => void;
};

export function MediaPreviewDialog({ asset, onClose, onDelete, onRename }: MediaPreviewDialogProps) {
    const router = useRouter();
    const promptApi = useMessagePrompt();
    const fileUrl = useWorkspaceAssetUrl(asset.storageFileId);
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const isVideo = asset.kind === "video";
    const title = asset.name?.trim() || `未命名${assetKindLabel(asset.kind)}`;
    const coverUrl = assetMetadataText(asset, "previewUrl");
    const playbackUrl = assetMetadataText(asset, "playbackUrl") ?? fileUrl.data ?? null;
    const primaryImageUrl = coverUrl ?? fileUrl.data ?? null;
    const imageUrl =
        primaryImageUrl && failedUrl !== primaryImageUrl
            ? primaryImageUrl
            : failedUrl === ASSET_MEDIA_FALLBACK_URL
              ? null
              : ASSET_MEDIA_FALLBACK_URL;
    const videoFailed = Boolean(playbackUrl) && failedUrl === playbackUrl;
    const model = assetMetadataText(asset, "model");
    const ratio = assetMetadataText(asset, "ratio");
    const resolution = assetMetadataText(asset, "resolution");
    const duration = asset.durationMs ? formatElapsedTime(asset.durationMs) : null;
    const dimensions = asset.width && asset.height ? `${asset.width} × ${asset.height}` : null;
    const sourceLabel = assetSourceLabel(asset.source);
    const assetPrompt = asset.prompt?.trim();
    const tags = asset.tags ?? [];
    const remixKind = asset.kind === "image" || asset.kind === "video" ? asset.kind : null;
    const remixPrompt = assetPrompt || asset.description?.trim() || title;
    const remixDuration =
        (asset.durationMs && asset.durationMs > 0
            ? String(Math.max(1, Math.round(asset.durationMs / 1000)))
            : assetMetadataText(asset, "duration")) ?? undefined;
    const remixSize =
        asset.width && asset.height ? `${asset.width}*${asset.height}` : normalizeSize(resolution ?? dimensions);
    const handleRemix = () => {
        if (!remixKind) {
            return;
        }

        onClose();
        saveDansComposerPrefill({
            capsule: {
                id: `asset-remix-${asset.id}`,
                kind: remixKind,
                label: AI_CHAT_TOOL_LABELS[remixKind],
            },
            id: `asset-remix-${asset.id}`,
            params: {
                background: assetMetadataText(asset, "background") ?? "auto",
                duration: remixKind === "video" ? (remixDuration ?? undefined) : undefined,
                model: model ?? undefined,
                modelId: assetMetadataText(asset, "modelId") ?? undefined,
                quantity: 1,
                ratio: ratio ?? undefined,
                resolution: resolution ?? undefined,
                size: remixSize,
            },
            prompt: remixPrompt,
        });
        promptApi.success({ content: `已将「${title}」带入 DANS 工作台。` });
        router.push(indexPageHref(INDEX_PAGE_KEYS.dans));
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

                    {asset.description?.trim() ? (
                        <p className={styles.mediaDialogDescription}>{asset.description.trim()}</p>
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

                    <div className={styles.mediaDialogActions}>
                        {remixKind ? (
                            <Button icon={<StarIcon />} onClick={handleRemix} theme="primary">
                                ✨做同款
                            </Button>
                        ) : null}
                        {playbackUrl || imageUrl ? (
                            <Button
                                href={playbackUrl ?? imageUrl ?? "#"}
                                icon={<LinkIcon />}
                                rel="noreferrer"
                                size="small"
                                tag="a"
                                target="_blank"
                                variant="text"
                            >
                                打开原文件
                            </Button>
                        ) : null}
                        {asset.generationTaskId ? (
                            <Button
                                icon={<HistoryIcon />}
                                onClick={() => router.push(indexGenerationHref(asset.generationTaskId ?? ""))}
                                size="small"
                                variant="text"
                            >
                                查看生成记录
                            </Button>
                        ) : null}
                        {onRename ? (
                            <Button icon={<Edit1Icon />} onClick={handleRename} size="small" variant="text">
                                重命名
                            </Button>
                        ) : null}
                        {onDelete ? (
                            <Button
                                icon={<DeleteIcon />}
                                onClick={handleDelete}
                                size="small"
                                theme="danger"
                                variant="text"
                            >
                                删除
                            </Button>
                        ) : null}
                    </div>
                </div>
            </div>
        </GlobalDialog>
    );
}

function normalizeSize(value?: string | null): string | undefined {
    const normalized = value?.replace(/\s*[×xX]\s*/g, "*").trim();

    return normalized || undefined;
}
