"use client";

import { useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { DownloadIcon, FileIcon, HistoryIcon, SoundIcon } from "tdesign-icons-react";
import { Button, Loading } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useFileParser } from "@/hooks/utils/use-file-parser";
import { formatBytes, formatDateTime } from "@/modules/_workspace/_console/composables/_format";
import type { WorkspaceAsset } from "@/modules/_workspace/_index/composables/_workspace-assets";
import { indexGenerationHref } from "@/routes/(_workspace)/(_index)/paths";

import { useWorkspaceAssetUrl } from "../composables/_asset-url";
import { assetFileFormat, assetKindLabel } from "../composables/_library-data";
import styles from "../styles/assets-view.module.css";

type FilePreviewDialogProps = {
    asset: WorkspaceAsset;
    downloading?: boolean;
    onClose: () => void;
    onDownload?: (asset: WorkspaceAsset) => void;
};

type PreviewKind = "audio" | "docx" | "pdf" | "sheet" | "text" | "unsupported";

type SheetPreview = {
    rows: string[][];
    sheetName: string;
    sheetCount: number;
};

export function FilePreviewDialog({ asset, downloading = false, onClose, onDownload }: FilePreviewDialogProps) {
    const router = useRouter();
    const fileUrl = useWorkspaceAssetUrl(asset.storageFileId);
    const { loading: parsing, renderDocx, parseSpreadsheet } = useFileParser();
    const docxRef = useRef<HTMLDivElement>(null);
    const [text, setText] = useState<string | null>(null);
    const [sheet, setSheet] = useState<SheetPreview | null>(null);
    const [error, setError] = useState<string | null>(null);
    const title = asset.name?.trim() || `未命名${assetKindLabel(asset.kind)}`;
    const format = assetFileFormat(asset);
    const previewKind = resolvePreviewKind(asset, format);
    const url = fileUrl.data;

    useEffect(() => {
        if (!url || !["docx", "sheet", "text"].includes(previewKind)) {
            return;
        }

        let disposed = false;
        const controller = new AbortController();

        const load = async () => {
            setError(null);
            setText(null);
            setSheet(null);

            try {
                const response = await fetch(url, { signal: controller.signal });

                if (!response.ok) {
                    throw new Error(`文件内容读取失败（${response.status}）`);
                }

                if (previewKind === "text") {
                    const content = await response.text();

                    if (!disposed) {
                        setText(content);
                    }
                    return;
                }

                const blob = await response.blob();
                const file = new File([blob], title, { type: asset.contentType ?? blob.type });

                if (previewKind === "docx") {
                    if (!docxRef.current) {
                        throw new Error("文档预览容器未就绪。");
                    }
                    await renderDocx(file, docxRef.current);
                    return;
                }

                const workbook = await parseSpreadsheet(file);
                const sheetName = workbook.SheetNames[0];
                const worksheet = sheetName ? workbook.Sheets[sheetName] : undefined;
                const XLSX = await import("xlsx");
                const rows = worksheet
                    ? XLSX.utils
                          .sheet_to_json<unknown[]>(worksheet, { defval: "", header: 1, raw: false })
                          .map((row) => row.map((cell) => spreadsheetCell(cell)))
                    : [];

                if (!disposed) {
                    setSheet({ rows, sheetCount: workbook.SheetNames.length, sheetName: sheetName ?? "工作表" });
                }
            } catch (cause) {
                if (!disposed && !(cause instanceof DOMException && cause.name === "AbortError")) {
                    setError(cause instanceof Error ? cause.message : "文件内容读取失败。");
                }
            }
        };

        void load();

        return () => {
            disposed = true;
            controller.abort();
        };
    }, [asset.contentType, parseSpreadsheet, previewKind, renderDocx, title, url]);

    const body = () => {
        if (fileUrl.isPending) {
            return (
                <div className={styles.filePreviewState} role="status">
                    <Loading loading size="24px" />
                    <span>正在获取文件地址</span>
                </div>
            );
        }

        if (fileUrl.isError || !url) {
            return (
                <div className={styles.filePreviewState} role="alert">
                    <FileIcon size={32} />
                    <strong>文件地址不可用</strong>
                    <span>请稍后重试，或下载文件后查看。</span>
                </div>
            );
        }

        if (error) {
            return (
                <div className={styles.filePreviewState} role="alert">
                    <FileIcon size={32} />
                    <strong>暂时无法预览这个文件</strong>
                    <span>{error}</span>
                    {onDownload ? (
                        <Button
                            icon={<DownloadIcon />}
                            onClick={() => onDownload(asset)}
                            size="small"
                            variant="outline"
                        >
                            下载文件
                        </Button>
                    ) : null}
                </div>
            );
        }

        if (previewKind === "pdf") {
            return <iframe className={styles.filePreviewFrame} src={url} title={`${title} 预览`} />;
        }

        if (previewKind === "audio") {
            return (
                <div className={styles.filePreviewAudioStage}>
                    <span aria-hidden className={styles.filePreviewAudioIcon}>
                        <SoundIcon size={34} />
                    </span>
                    <strong>{title}</strong>
                    <audio className={styles.filePreviewAudio} controls preload="metadata" src={url}>
                        当前浏览器不支持音频播放。
                    </audio>
                </div>
            );
        }

        if (previewKind === "text") {
            return text === null ? (
                <div className={styles.filePreviewState} role="status">
                    <Loading loading size="24px" />
                    <span>正在读取文件</span>
                </div>
            ) : (
                <pre className={styles.filePreviewText}>{text}</pre>
            );
        }

        if (previewKind === "docx") {
            return (
                <div className={styles.filePreviewDocxWrap}>
                    {parsing ? (
                        <div className={styles.filePreviewState} role="status">
                            <Loading loading size="24px" />
                            <span>正在解析文档</span>
                        </div>
                    ) : null}
                    <div className={styles.filePreviewDocx} ref={docxRef} />
                </div>
            );
        }

        if (previewKind === "sheet") {
            return sheet === null ? (
                <div className={styles.filePreviewState} role="status">
                    <Loading loading size="24px" />
                    <span>正在读取工作表</span>
                </div>
            ) : (
                <div className={styles.filePreviewSheet}>
                    <div className={styles.filePreviewSheetMeta}>
                        <span>{sheet.sheetName}</span>
                        <span>共 {sheet.sheetCount} 个工作表</span>
                    </div>
                    {sheet.rows.length > 0 ? (
                        <div className={styles.filePreviewSheetScroll}>
                            <table className={styles.filePreviewSheetTable}>
                                {sheet.rows[0] ? (
                                    <thead>
                                        <tr>
                                            {sheet.rows[0].map((cell, index) => (
                                                <th key={`head:${index}`}>{cell}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                ) : null}
                                <tbody>
                                    {sheet.rows.slice(1).map((row, rowIndex) => (
                                        <tr key={`row:${rowIndex}`}>
                                            {row.map((cell, cellIndex) => (
                                                <td key={`cell:${rowIndex}:${cellIndex}`}>{cell}</td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <span className={styles.filePreviewSheetEmpty}>工作表没有可展示的数据。</span>
                    )}
                </div>
            );
        }

        return (
            <div className={styles.filePreviewState}>
                <FileIcon size={32} />
                <strong>当前格式暂不支持在线预览</strong>
                <span>{format} 文件请下载后查看。</span>
                {onDownload ? (
                    <Button icon={<DownloadIcon />} onClick={() => onDownload(asset)} size="small" variant="outline">
                        下载文件
                    </Button>
                ) : null}
            </div>
        );
    };

    return (
        <GlobalDialog
            footer={
                <div className={styles.filePreviewFooter}>
                    <span className={styles.filePreviewMeta}>
                        {format} · {formatBytes(asset.size)} · 上传于{" "}
                        {formatDateTime(asset.updatedAt ?? asset.createdAt)}
                    </span>
                    <div className={styles.filePreviewActions}>
                        {asset.generationTaskId ? (
                            <Button
                                icon={<HistoryIcon />}
                                onClick={() => router.push(indexGenerationHref(asset.generationTaskId ?? ""))}
                                variant="text"
                            >
                                查看生成记录
                            </Button>
                        ) : null}
                        {onDownload ? (
                            <Button icon={<DownloadIcon />} loading={downloading} onClick={() => onDownload(asset)}>
                                下载文件
                            </Button>
                        ) : null}
                    </div>
                </div>
            }
            onClose={onClose}
            open
            title={`预览 · ${title}`}
            width="min(1080px, calc(100vw - 32px))"
        >
            <div className={styles.filePreview}>{body()}</div>
        </GlobalDialog>
    );
}

// 按扩展名和 MIME 决定预览方式，未知格式只提示下载。
function resolvePreviewKind(asset: WorkspaceAsset, format: string): PreviewKind {
    if (asset.kind === "audio") {
        return "audio";
    }
    if (format === "PDF") {
        return "pdf";
    }
    if (format === "DOCX") {
        return "docx";
    }
    if (["CSV", "XLS", "XLSX"].includes(format)) {
        return "sheet";
    }
    if (["MD", "TXT"].includes(format)) {
        return "text";
    }

    return "unsupported";
}

function spreadsheetCell(value: unknown): string {
    if (typeof value === "string") {
        return value;
    }
    if (typeof value === "number" || typeof value === "boolean") {
        return String(value);
    }
    if (value === null || value === undefined) {
        return "";
    }

    return JSON.stringify(value) ?? "";
}
