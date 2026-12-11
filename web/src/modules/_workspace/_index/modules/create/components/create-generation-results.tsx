"use client";

import { useRef, useState } from "react";

import Image from "next/image";
import Link from "next/link";

import type { ArchivedResult, GenerationTaskSummary } from "@pudans-dev/api-client";
import { useQuery } from "@tanstack/react-query";
import { Button, Loading } from "tdesign-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { createStorageFileDownloadUrl } from "@/modules/_workspace/_console/composables/_storage";
import { indexGenerationHref } from "@/routes/(_workspace)/(_index)/paths";

import { getGenerationTaskResult } from "../composables/_generation";
import styles from "../styles/create-view.module.css";
import { TemplatePublishDialog } from "./template-publish-dialog";

const DOWNLOAD_URL_STALE_TIME = 4 * 60 * 1000;
const PREVIEW_IMAGE_SIZES = "(max-width: 767px) 50vw, (max-width: 1279px) 33vw, 25vw";
const DEFAULT_MEDIA_ASPECT_RATIO = "3 / 4";

type StoredResult = ArchivedResult & { fileId: string };
type CompletedTask = GenerationTaskSummary & { id: string };
type ResultFileEntry = {
    assetId?: string;
    file: StoredResult;
};

type CreateGenerationTilesProps = {
    tasks: GenerationTaskSummary[];
};

export function CreateGenerationTiles({ tasks }: CreateGenerationTilesProps) {
    return (
        <>
            {tasks.filter(isCompletedTask).map((task) => (
                <GenerationTaskTiles key={task.id} task={task} />
            ))}
        </>
    );
}

function GenerationTaskTiles({ task }: { task: CompletedTask }) {
    const resultQuery = useQuery({
        queryFn: () => getGenerationTaskResult(task.id),
        queryKey: ["index", "creation", "generation-result", task.id],
    });
    const storageFiles = resultQuery.data?.storageFiles ?? [];
    const resultAssetIds = resultQuery.data?.resultAssetIds ?? [];
    const registrationState = resultQuery.data?.registrationState;
    const multiFileResult = storageFiles.length > 1;
    // 多结果任务缺少文件与资产的可靠对应关系，禁止猜测映射。
    const filesMappable =
        registrationState === "registered" &&
        storageFiles.length === 1 &&
        resultAssetIds.length === 1 &&
        storageFiles.every((file) => Boolean(file.fileId)) &&
        resultAssetIds.every((assetId) => Boolean(assetId?.trim()));
    const files: ResultFileEntry[] = storageFiles.flatMap((file, index) =>
        file.fileId
            ? [
                  {
                      assetId: filesMappable ? resultAssetIds[index] : undefined,
                      file: file as StoredResult,
                  },
              ]
            : [],
    );

    if (resultQuery.isPending) {
        return <GenerationTilePlaceholder />;
    }
    if (resultQuery.isError) {
        return (
            <GenerationTileState
                message={consoleErrorMessage(resultQuery.error)}
                onRetry={() => void resultQuery.refetch()}
            />
        );
    }
    if (files.length === 0) {
        return <GenerationTileState message="结果文件尚未归档。" onRetry={() => void resultQuery.refetch()} />;
    }

    const templateMediaSupported = supportsTemplateMedia(task, files);
    const publishBlockedReason = multiFileResult
        ? "当前生成任务包含多个结果，暂不支持发布为模板。"
        : filesMappable
          ? undefined
          : "结果资产尚未完成登记，暂时无法发布为模板。";

    return (
        <>
            {files.map((entry) => (
                <GenerationMediaTile
                    assetId={entry.assetId}
                    file={entry.file}
                    key={entry.file.fileId}
                    publishBlockedReason={publishBlockedReason}
                    taskId={task.id}
                    templateMediaSupported={templateMediaSupported}
                />
            ))}
        </>
    );
}

function GenerationMediaTile({
    assetId,
    file,
    publishBlockedReason,
    taskId,
    templateMediaSupported,
}: {
    assetId?: string;
    file: StoredResult;
    publishBlockedReason?: string;
    taskId: string;
    templateMediaSupported: boolean;
}) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [aspectRatio, setAspectRatio] = useState(DEFAULT_MEDIA_ASPECT_RATIO);
    const [publishOpen, setPublishOpen] = useState(false);
    const urlQuery = useQuery({
        queryFn: () => createStorageFileDownloadUrl(file.fileId),
        queryKey: ["index", "creation", "generation-file-url", file.fileId],
        staleTime: DOWNLOAD_URL_STALE_TIME,
    });
    const url = urlQuery.data;

    if (urlQuery.isPending) {
        return <GenerationTilePlaceholder />;
    }
    if (urlQuery.isError || !url) {
        return <GenerationTileState message="结果地址读取失败。" onRetry={() => void urlQuery.refetch()} />;
    }

    const href = indexGenerationHref(taskId);
    const image = isImageResult(file);
    const video = isVideoResult(file);
    const audio = isAudioResult(file);
    const applyNaturalSize = (width: number, height: number) => {
        if (width > 0 && height > 0) {
            setAspectRatio(`${width} / ${height}`);
        }
    };
    const startPreview = () => {
        const videoElement = videoRef.current;

        if (!videoElement) {
            return;
        }

        void videoElement.play().catch(() => undefined);
    };
    const stopPreview = () => {
        videoRef.current?.pause();
    };

    return (
        <>
            <div
                className={`${styles.feedTile} ${styles.generationTile}`}
                onBlurCapture={stopPreview}
                onFocusCapture={startPreview}
                onMouseEnter={startPreview}
                onMouseLeave={stopPreview}
                style={{ aspectRatio }}
            >
                {image ? (
                    <Image
                        alt=""
                        className={styles.generationTileMedia}
                        fill
                        onLoad={(event) =>
                            applyNaturalSize(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)
                        }
                        sizes={PREVIEW_IMAGE_SIZES}
                        src={url}
                        unoptimized
                    />
                ) : null}
                {video ? (
                    <video
                        aria-hidden
                        className={styles.generationTileMedia}
                        loop
                        muted
                        onLoadedMetadata={(event) =>
                            applyNaturalSize(event.currentTarget.videoWidth, event.currentTarget.videoHeight)
                        }
                        playsInline
                        preload="metadata"
                        ref={videoRef}
                        src={url}
                    />
                ) : null}
                {!image && !video ? (
                    <div
                        aria-hidden
                        className={`${styles.generationTileFallback} ${audio ? styles.generationTileAudio : ""}`}
                    />
                ) : null}
                <Link aria-label="打开生成详情" className={styles.templateCardLink} href={href} />
                <div
                    className={styles.generationTileHover}
                    style={{ flexWrap: "wrap", gap: 8, padding: "0 10px", zIndex: 2 }}
                >
                    <Link className={styles.generationTileAction} href={href}>
                        做同款
                    </Link>
                    {templateMediaSupported ? (
                        <Button
                            disabled={!assetId}
                            onClick={() => setPublishOpen(true)}
                            size="small"
                            title={assetId ? undefined : publishBlockedReason}
                        >
                            发布为模板
                        </Button>
                    ) : null}
                </div>
                {templateMediaSupported && !assetId ? (
                    <span
                        aria-live="polite"
                        style={{
                            position: "absolute",
                            zIndex: 2,
                            top: 8,
                            left: 8,
                            right: 8,
                            padding: "4px 8px",
                            borderRadius: 6,
                            color: "#fff",
                            background: "rgb(12 16 24 / 72%)",
                            fontSize: 11,
                            lineHeight: "16px",
                            pointerEvents: "none",
                        }}
                    >
                        {publishBlockedReason}
                    </span>
                ) : null}
            </div>
            {publishOpen && assetId ? (
                <TemplatePublishDialog
                    generationTaskId={taskId}
                    onClose={() => setPublishOpen(false)}
                    resultAssetId={assetId}
                />
            ) : null}
        </>
    );
}

function supportsTemplateMedia(task: CompletedTask, files: ResultFileEntry[]): boolean {
    const mediaType = task.mediaType?.toLowerCase();

    if (mediaType === "image" || mediaType === "video") {
        return true;
    }
    if (mediaType) {
        return false;
    }

    return files.some((entry) => isImageResult(entry.file) || isVideoResult(entry.file));
}

function GenerationTilePlaceholder() {
    return (
        <div className={`${styles.feedTile} ${styles.generationTile}`}>
            <div className={styles.generationTileState}>
                <Loading loading size="small" />
            </div>
        </div>
    );
}

function GenerationTileState({ message, onRetry }: { message: string; onRetry?: () => void }) {
    return (
        <div className={`${styles.feedTile} ${styles.generationTile}`}>
            <div className={styles.generationTileState}>
                <span>{message}</span>
                {onRetry ? (
                    <Button onClick={onRetry} size="small" variant="outline">
                        重试
                    </Button>
                ) : null}
            </div>
        </div>
    );
}

function isImageResult(file: StoredResult): boolean {
    return file.contentType?.startsWith("image/") === true || file.mediaType === "image";
}

function isVideoResult(file: StoredResult): boolean {
    return file.contentType?.startsWith("video/") === true || file.mediaType === "video";
}

function isAudioResult(file: StoredResult): boolean {
    return file.contentType?.startsWith("audio/") === true || file.mediaType === "audio";
}

function isCompletedTask(task: GenerationTaskSummary): task is CompletedTask {
    return task.status === "succeeded" && Boolean(task.id);
}
