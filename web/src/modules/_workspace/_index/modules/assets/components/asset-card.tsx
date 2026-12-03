"use client";

import { type MouseEvent, useState } from "react";

import Image from "next/image";
import { useRouter } from "next/navigation";

import {
    BrowseIcon,
    DeleteIcon,
    DownloadIcon,
    Edit1Icon,
    FileExcelIcon,
    FileIcon,
    FilePdfIcon,
    FileTxtIcon,
    FileWordIcon,
    FileZipIcon,
    FontBackgroundIcon,
    HistoryIcon,
    PlayCircleFilledIcon,
    SoundIcon,
} from "tdesign-icons-react";
import { Button, Card, Checkbox, Loading, Popconfirm, Space, Tag } from "tdesign-react";

import { formatBytes, formatDateTime, formatElapsedTime } from "@/modules/_workspace/_console/composables/_format";
import type { WorkspaceAsset } from "@/modules/_workspace/_index/composables/_workspace-assets";
import { indexGenerationHref } from "@/routes/(_workspace)/(_index)/paths";

import { ExploreKindIcon } from "../../explore/components/explore-kind-icon";
import { useWorkspaceAssetUrl } from "../composables/_asset-url";
import {
    assetFileActionLabel,
    assetFileFormat,
    assetKindLabel,
    assetMetadataText,
    assetSourceIsGenerated,
    assetSourceVerb,
} from "../composables/_library-data";
import styles from "../styles/assets-view.module.css";
import { AssetSourceBadge, AssetSourceIcon, assetSourceTone } from "./asset-source-badge";

type AssetCardProps = {
    asset: WorkspaceAsset;
    downloading?: boolean;
    modelLabel?: string;
    onOpen?: (asset: WorkspaceAsset) => void;
    onDelete?: (asset: WorkspaceAsset) => void;
    onDownload?: (asset: WorkspaceAsset) => void;
    onRename?: (asset: WorkspaceAsset) => void;
    onToggleSelect?: () => void;
    selected?: boolean;
    selectionMode?: boolean;
};

export function AssetCard({
    asset,
    downloading = false,
    modelLabel,
    onDelete,
    onDownload,
    onOpen,
    onRename,
    onToggleSelect,
    selected = false,
    selectionMode = false,
}: AssetCardProps) {
    const router = useRouter();
    const fileUrl = useWorkspaceAssetUrl(asset.storageFileId);
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const signedUrl = fileUrl.data;
    const isImage = asset.kind === "image";
    const isVideo = asset.kind === "video";
    const isMedia = isImage || isVideo;
    const generatedSource = assetSourceIsGenerated(asset.source);
    const title = asset.name?.trim() || `未命名${assetKindLabel(asset.kind)}`;
    const updatedAt = asset.updatedAt ?? asset.createdAt;
    const tags = asset.tags ?? [];
    const fileFormat = isMedia ? null : assetFileFormat(asset);
    const dimensions = isMedia && asset.width && asset.height ? `${asset.width} × ${asset.height}` : null;
    const size = asset.size !== undefined && asset.size > 0 ? formatBytes(asset.size) : null;
    const duration = asset.durationMs ? formatElapsedTime(asset.durationMs) : null;
    const coverUrl = assetMetadataText(asset, "previewUrl");
    const resolvedModelLabel = isMedia ? modelLabel?.trim() || assetMetadataText(asset, "model") : null;
    const primaryImageUrl = coverUrl ?? (isImage ? (signedUrl ?? null) : null);
    const imageUrl = primaryImageUrl && failedUrl !== primaryImageUrl ? primaryImageUrl : null;
    const videoPreviewUrl = !primaryImageUrl && signedUrl && failedUrl !== signedUrl ? signedUrl : null;
    const interactive = Boolean(onOpen) && (isMedia || asset.kind !== "other");
    const handleCardClick = (event: MouseEvent<HTMLElement>) => {
        if ((event.target as HTMLElement).closest("a,button,input,label")) {
            return;
        }

        if (selectionMode) {
            onToggleSelect?.();
            return;
        }
        if (!interactive) {
            return;
        }

        onOpen?.(asset);
    };

    const previewContent = (
        <>
            {videoPreviewUrl ? (
                <video
                    className={styles.assetVideo}
                    muted
                    onError={() => setFailedUrl(videoPreviewUrl)}
                    playsInline
                    preload="metadata"
                    src={videoPreviewUrl}
                />
            ) : imageUrl ? (
                <Image
                    alt={title}
                    className={styles.assetImage}
                    fill
                    loading="eager"
                    onError={() => setFailedUrl(primaryImageUrl)}
                    sizes="(max-width: 767px) 100vw, (max-width: 1279px) 33vw, 25vw"
                    src={imageUrl}
                    unoptimized
                />
            ) : fileUrl.isPending && asset.storageFileId ? (
                <span className={styles.assetFallback}>
                    <Loading loading size="20px" />
                    <span>正在获取文件地址</span>
                </span>
            ) : (
                <span className={styles.assetFallback}>
                    <ExploreKindIcon kind={asset.kind} size={30} />
                    <span>{mediaFailureCopy(Boolean(asset.storageFileId), fileUrl.isError)}</span>
                </span>
            )}
            {isVideo ? (
                <>
                    <span aria-hidden className={styles.playOverlay}>
                        <PlayCircleFilledIcon size={46} />
                    </span>
                    {duration ? <span className={styles.durationBadge}>{duration}</span> : null}
                </>
            ) : null}
            <AssetSourceBadge shifted={selectionMode} source={asset.source} />
        </>
    );

    return (
        <div className={styles.assetCardShell} onClick={handleCardClick}>
            <Card
                bordered={false}
                bodyClassName={styles.assetCardBody}
                bodyStyle={{ padding: 0 }}
                className={`${styles.assetCard} ${isMedia ? styles.assetMediaCard : styles.assetFileCard} ${
                    selected ? styles.assetCardSelected : ""
                }`}
            >
                {isMedia ? (
                    onOpen && !selectionMode ? (
                        <Button
                            aria-label={`预览${title}`}
                            className={`${styles.assetPreview} ${styles.assetPreviewButton} ${
                                isVideo ? styles.assetVideoPreview : ""
                            }`}
                            onClick={() => onOpen(asset)}
                            type="button"
                            variant="text"
                        >
                            {previewContent}
                        </Button>
                    ) : (
                        <div className={`${styles.assetPreview} ${isVideo ? styles.assetVideoPreview : ""}`}>
                            {previewContent}
                        </div>
                    )
                ) : null}

                {selectionMode ? (
                    <span className={styles.selectionControl}>
                        <Checkbox aria-label={`选择${title}`} checked={selected} onChange={() => onToggleSelect?.()} />
                    </span>
                ) : null}

                <div className={styles.assetBody}>
                    {isMedia ? (
                        <span className={styles.assetTitle} title={title}>
                            {title}
                        </span>
                    ) : (
                        <div className={styles.fileHeading}>
                            <span
                                aria-hidden
                                className={`${styles.fileGlyph} ${
                                    fileFormat ? fileGlyphTone(asset.kind, fileFormat) : ""
                                }`}
                            >
                                {fileGlyphIcon(asset.kind, fileFormat)}
                            </span>
                            <span className={styles.fileHeadingCopy}>
                                <span className={styles.assetTitle} title={title}>
                                    {title}
                                </span>
                                <span className={styles.fileKind}>{assetKindLabel(asset.kind)}</span>
                            </span>
                        </div>
                    )}

                    {asset.description?.trim() ? (
                        <p className={styles.assetDescription}>{asset.description.trim()}</p>
                    ) : null}

                    <div className={styles.assetMeta}>
                        <span className={`${styles.assetSourceMeta} ${assetSourceTone(asset.source)}`}>
                            <AssetSourceIcon source={asset.source} />
                            <span>{`${assetSourceVerb(asset.source)} ${formatDateTime(updatedAt)}`}</span>
                        </span>
                        {resolvedModelLabel ? (
                            <span className={styles.assetModelMeta} title={resolvedModelLabel}>
                                <span>模型</span>
                                <span>{resolvedModelLabel}</span>
                            </span>
                        ) : null}
                        {!isMedia && fileFormat ? (
                            <span>
                                {fileFormat}
                                {size ? ` · ${size}` : null}
                            </span>
                        ) : size ? (
                            <span>{size}</span>
                        ) : null}
                        {dimensions ? <span>{dimensions}</span> : null}
                        {duration ? <span>{duration}</span> : null}
                    </div>

                    {tags.length > 0 ? (
                        <div className={styles.tagList}>
                            {tags.slice(0, 4).map((tag) => (
                                <Tag key={tag} size="small" variant="light">
                                    {tag}
                                </Tag>
                            ))}
                            {tags.length > 4 ? (
                                <span className={styles.tagOverflow}>另有 {tags.length - 4} 个标签</span>
                            ) : null}
                        </div>
                    ) : null}

                    <Space breakLine className={styles.assetActions} size="small">
                        {!isMedia && asset.kind !== "other" && onOpen ? (
                            <Button
                                icon={fileActionIcon(asset.kind)}
                                onClick={() => onOpen(asset)}
                                size="small"
                                variant="text"
                            >
                                {assetFileActionLabel(asset.kind)}
                            </Button>
                        ) : null}
                        {!isMedia && asset.kind === "other" && onDownload ? (
                            <Button
                                icon={<DownloadIcon />}
                                loading={downloading}
                                onClick={() => onDownload(asset)}
                                size="small"
                                variant="text"
                            >
                                下载文件
                            </Button>
                        ) : null}
                        {!isMedia && asset.kind !== "other" && onDownload ? (
                            <Button
                                icon={<DownloadIcon />}
                                loading={downloading}
                                onClick={() => onDownload(asset)}
                                size="small"
                                variant="text"
                            >
                                下载
                            </Button>
                        ) : null}
                        {isMedia && onDownload ? (
                            <Button
                                icon={<DownloadIcon />}
                                loading={downloading}
                                onClick={() => onDownload(asset)}
                                size="small"
                                variant="text"
                            >
                                下载原文件
                            </Button>
                        ) : null}
                        {generatedSource && asset.generationTaskId ? (
                            <Button
                                icon={<HistoryIcon />}
                                onClick={() => router.push(indexGenerationHref(asset.generationTaskId ?? ""))}
                                size="small"
                                variant="text"
                            >
                                查看生成记录
                            </Button>
                        ) : null}
                        {onRename && (isMedia || asset.source === "upload") ? (
                            <Button icon={<Edit1Icon />} onClick={() => onRename(asset)} size="small" variant="text">
                                重命名
                            </Button>
                        ) : null}
                        {onDelete ? (
                            <Popconfirm
                                cancelBtn="取消"
                                confirmBtn={{ content: "删除", theme: "danger" }}
                                content={`删除「${title}」后将无法恢复。`}
                                onConfirm={() => onDelete(asset)}
                                placement="top"
                                theme="danger"
                            >
                                <Button icon={<DeleteIcon />} size="small" theme="danger" variant="text">
                                    删除
                                </Button>
                            </Popconfirm>
                        ) : null}
                    </Space>
                </div>
            </Card>
        </div>
    );
}

// 扩展名决定文件图标，未知格式回落到通用文件图标。
function fileGlyphIcon(kind: string | undefined, format: string | null) {
    if (kind === "audio") {
        return <SoundIcon size={22} />;
    }
    if (format === "PDF") {
        return <FilePdfIcon size={22} />;
    }
    if (format && ["DOC", "DOCX", "RTF"].includes(format)) {
        return <FileWordIcon size={22} />;
    }
    if (format && ["CSV", "XLS", "XLSX"].includes(format)) {
        return <FileExcelIcon size={22} />;
    }
    if (format && ["7Z", "RAR", "ZIP"].includes(format)) {
        return <FileZipIcon size={22} />;
    }
    if (format && ["MD", "TXT"].includes(format)) {
        return <FileTxtIcon size={22} />;
    }
    if (format && ["OTF", "TTF", "WOFF", "WOFF2"].includes(format)) {
        return <FontBackgroundIcon size={22} />;
    }

    return <FileIcon size={22} />;
}

// 图标底色按文档、表格、压缩包、字体和音频分组。
function fileGlyphTone(kind: string | undefined, format: string): string {
    if (kind === "audio") {
        return styles.fileGlyphAudio;
    }
    if (["OTF", "TTF", "WOFF", "WOFF2"].includes(format)) {
        return styles.fileGlyphFont;
    }
    if (["7Z", "RAR", "ZIP"].includes(format)) {
        return styles.fileGlyphArchive;
    }
    if (["CSV", "XLS", "XLSX"].includes(format)) {
        return styles.fileGlyphSpreadsheet;
    }
    if (["MD", "TXT"].includes(format)) {
        return styles.fileGlyphText;
    }

    return styles.fileGlyphDocument;
}

// 文件主操作沿用类型语义，音频播放、文档预览、其余下载。
function fileActionIcon(kind: string | undefined) {
    if (kind === "audio") {
        return <SoundIcon size={14} />;
    }
    if (kind === "document") {
        return <BrowseIcon size={14} />;
    }

    return <DownloadIcon size={14} />;
}

// 存储文件与预览缺一不可，提示只说明可确认的原因。
function mediaFailureCopy(hasStorageFile: boolean, requestFailed: boolean): string {
    if (!hasStorageFile) {
        return "该素材没有关联存储文件";
    }
    if (requestFailed) {
        return "文件地址不可用";
    }

    return "暂无预览";
}
