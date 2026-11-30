"use client";

import { type ReactNode, useState } from "react";

import Image from "next/image";

import { useQuery } from "@tanstack/react-query";
import { FileIcon, LinkIcon, MusicIcon } from "tdesign-icons-react";
import { Alert, Button, Drawer, Loading, Skeleton, Tag } from "tdesign-react";

import { useWorkspaceAssetUrl } from "@/modules/_workspace/_index/modules/assets/composables/_asset-url";
// 类型与来源复用资产库中文口径，保持控制台与用户端命名一致。
import { assetKindLabel, assetSourceLabel } from "@/modules/_workspace/_index/modules/assets/composables/_library-data";

import { CopyableIdentifier } from "../../../../components/copyable-identifier";
import { DescriptionGrid } from "../../../../components/description-grid";
import { EmptyValue } from "../../../../components/empty-value";
import { ObjectDetails } from "../../../../components/object-details";
import { consoleErrorMessage } from "../../../../composables/_errors";
import { formatBytes, formatDateTime, formatElapsedTime } from "../../../../composables/_format";
import { type Asset, getAsset } from "../../composables/_dans";

export type AssetWithStorage = Asset & {
    settings?: Record<string, unknown>;
    storageFileId?: string;
    updatedAt?: string;
};

type AssetDetailDrawerProps = {
    asset: AssetWithStorage;
    onClose: () => void;
};

type AssetMediaKind = "audio" | "file" | "image" | "video";

// 集中展示资产预览、元数据和生成参数。
export function AssetDetailDrawer({ asset, onClose }: AssetDetailDrawerProps) {
    const detailQuery = useQuery({
        queryFn: async () => (await getAsset(asset.id)) as AssetWithStorage,
        queryKey: ["dans", "creation", "asset-detail", asset.id],
    });
    const detail = detailQuery.data ?? asset;
    const metadataPreview = previewUrlOf(detail.metadata);
    const fileUrl = useWorkspaceAssetUrl(metadataPreview ? undefined : detail.storageFileId);
    const signedUrl = metadataPreview ?? fileUrl.data;
    const [failedUrl, setFailedUrl] = useState<string>();
    const mediaKind = assetMediaKind(detail);
    const mediaFailed = Boolean(signedUrl) && failedUrl === signedUrl;
    const dimensions = detail.width && detail.height ? `${detail.width} × ${detail.height}` : <EmptyValue />;
    const tags = detail.tags ?? [];

    return (
        <Drawer
            attach="body"
            closeBtn
            destroyOnClose
            footer={false}
            header="资产详情"
            onClose={onClose}
            size="min(760px, 100vw)"
            visible
        >
            <div className="flex min-w-0 flex-col gap-6">
                {detailQuery.error ? (
                    <Alert
                        message={`资产详情加载失败：${consoleErrorMessage(detailQuery.error)}`}
                        operation={
                            <Button onClick={() => void detailQuery.refetch()} size="small" variant="text">
                                重试
                            </Button>
                        }
                        theme="error"
                    />
                ) : null}
                {detailQuery.isPending ? <Skeleton animation="gradient" theme="paragraph" /> : null}

                <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                        <span className="text-lg font-semibold break-words">{detail.name || "未命名资产"}</span>
                        <span className="text-xs text-[var(--td-text-color-placeholder)]">
                            {assetKindLabel(detail.kind)} · {assetSourceLabel(detail.source)}
                        </span>
                    </div>
                    {detail.status ? <Tag variant="light">{detail.status}</Tag> : null}
                </div>

                <DescriptionGrid
                    columns={2}
                    items={[
                        { label: "资产标识", value: <CopyableIdentifier mask value={detail.id} /> },
                        { label: "类型", value: assetKindLabel(detail.kind) },
                        { label: "来源", value: assetSourceLabel(detail.source) },
                        { label: "状态", value: detail.status ?? <EmptyValue /> },
                        { label: "内容类型", value: detail.contentType ?? <EmptyValue /> },
                        { label: "大小", value: formatBytes(detail.size) },
                        { label: "尺寸", value: dimensions },
                        { label: "时长", value: formatElapsedTime(detail.durationMs) },
                        { label: "所属账号", value: detail.ownerId ?? <EmptyValue /> },
                        { label: "工作区", value: detail.workspaceId ?? <EmptyValue /> },
                        {
                            label: "生成任务",
                            value: <CopyableIdentifier mask value={detail.generationTaskId} />,
                        },
                        { label: "父资产", value: <CopyableIdentifier mask value={detail.parentAssetId} /> },
                        { label: "创建时间", value: formatDateTime(detail.createdAt) },
                        { label: "更新时间", value: formatDateTime(detail.updatedAt) },
                    ]}
                />

                <section className="flex min-w-0 flex-col gap-2">
                    <SectionHeading title="预览" />
                    {signedUrl && !mediaFailed ? (
                        <AssetPreview
                            asset={detail}
                            mediaKind={mediaKind}
                            onError={() => setFailedUrl(signedUrl)}
                            signedUrl={signedUrl}
                        />
                    ) : fileUrl.isPending && !metadataPreview && detail.storageFileId ? (
                        <PreviewPlaceholder>
                            <Loading loading size="20px" />
                            <span>正在获取文件地址</span>
                        </PreviewPlaceholder>
                    ) : mediaFailed || fileUrl.isError ? (
                        <PreviewPlaceholder>
                            <FileIcon size={30} />
                            <span>文件无法加载</span>
                            <Button
                                onClick={() => {
                                    setFailedUrl(undefined);
                                    if (!metadataPreview) {
                                        void fileUrl.refetch();
                                    }
                                }}
                                size="small"
                                variant="text"
                            >
                                重试
                            </Button>
                        </PreviewPlaceholder>
                    ) : (
                        <PreviewPlaceholder>
                            <FileIcon size={30} />
                            <span>暂无预览</span>
                        </PreviewPlaceholder>
                    )}
                    {fileUrl.error && !metadataPreview ? (
                        <Alert
                            message={`文件地址获取失败：${consoleErrorMessage(fileUrl.error)}`}
                            operation={
                                <Button onClick={() => void fileUrl.refetch()} size="small" variant="text">
                                    重试
                                </Button>
                            }
                            theme="error"
                        />
                    ) : null}
                    {signedUrl ? (
                        <a
                            className="inline-flex w-fit items-center gap-1 text-sm text-[var(--td-brand-color)]"
                            href={signedUrl}
                            rel="noreferrer"
                            target="_blank"
                        >
                            <LinkIcon size={14} />
                            {mediaKind === "file" ? "打开文件" : "打开原文件"}
                        </a>
                    ) : null}
                </section>

                <section className="flex min-w-0 flex-col gap-2">
                    <SectionHeading title="提示词" />
                    <pre className="m-0 max-h-[240px] overflow-auto rounded-lg border border-[var(--td-component-stroke)] bg-[var(--td-bg-color-secondarycontainer)] p-3 font-sans text-sm leading-6 break-words whitespace-pre-wrap">
                        {detail.prompt?.trim() || "未填写"}
                    </pre>
                </section>

                <section className="flex min-w-0 flex-col gap-2">
                    <SectionHeading title="描述" />
                    <p className="m-0 text-sm leading-6 break-words whitespace-pre-wrap">
                        {detail.description?.trim() || "未填写"}
                    </p>
                </section>

                <section className="flex min-w-0 flex-col gap-2">
                    <SectionHeading aside={`共 ${tags.length} 个`} title="标签" />
                    {tags.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                            {tags.map((tag) => (
                                <Tag key={tag} size="small" variant="light">
                                    {tag}
                                </Tag>
                            ))}
                        </div>
                    ) : (
                        <EmptyValue />
                    )}
                </section>

                <section className="flex min-w-0 flex-col gap-2">
                    <SectionHeading title="元数据" />
                    <ObjectDetails emptyText="未填写" value={detail.metadata} />
                </section>

                <section className="flex min-w-0 flex-col gap-2">
                    <SectionHeading title="资产参数" />
                    {detailQuery.isPending ? (
                        <Skeleton animation="gradient" theme="paragraph" />
                    ) : (
                        <ObjectDetails emptyText="未填写" value={detail.settings} />
                    )}
                </section>
            </div>
        </Drawer>
    );
}

// 按媒体类型选择预览控件，普通文件保留原文件入口。
function AssetPreview({
    asset,
    mediaKind,
    onError,
    signedUrl,
}: {
    asset: AssetWithStorage;
    mediaKind: AssetMediaKind;
    onError: () => void;
    signedUrl: string;
}) {
    if (mediaKind === "image") {
        return (
            <div className="relative h-[320px] w-full overflow-hidden rounded-xl border border-[var(--td-component-stroke)] bg-[var(--td-bg-color-secondarycontainer)]">
                <Image
                    alt={asset.name || "资产预览"}
                    className="object-contain"
                    fill
                    onError={onError}
                    sizes="(max-width: 767px) 100vw, 760px"
                    src={signedUrl}
                    unoptimized
                />
            </div>
        );
    }
    if (mediaKind === "video") {
        return (
            <video
                className="max-h-[420px] w-full rounded-xl border border-[var(--td-component-stroke)] bg-black"
                controls
                onError={onError}
                playsInline
                preload="metadata"
                src={signedUrl}
            />
        );
    }
    if (mediaKind === "audio") {
        return (
            <div className="flex min-w-0 items-center gap-3 rounded-xl border border-[var(--td-component-stroke)] p-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[var(--td-bg-color-secondarycontainer)]">
                    <MusicIcon size={24} />
                </span>
                <audio className="min-w-0 flex-1" controls onError={onError} preload="metadata" src={signedUrl} />
            </div>
        );
    }

    return (
        <div className="flex min-w-0 items-center gap-3 rounded-xl border border-[var(--td-component-stroke)] p-4">
            <FileIcon size={30} />
            <div className="flex min-w-0 flex-col gap-1">
                <span className="truncate text-sm font-medium">{asset.name || "未命名文件"}</span>
                <span className="text-xs text-[var(--td-text-color-placeholder)]">
                    {asset.contentType ?? "未知内容类型"}
                </span>
            </div>
        </div>
    );
}

// 统一空预览和加载失败时的占位高度，避免抽屉内容跳动。
function PreviewPlaceholder({ children }: { children: ReactNode }) {
    return (
        <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--td-component-stroke)] text-sm text-[var(--td-text-color-placeholder)]">
            {children}
        </div>
    );
}

function SectionHeading({ aside, title }: { aside?: string; title: string }) {
    return (
        <div className="flex min-w-0 items-center justify-between gap-3">
            <span className="text-base font-semibold">{title}</span>
            {aside ? <span className="text-xs text-[var(--td-text-color-placeholder)]">{aside}</span> : null}
        </div>
    );
}

// 先读取元数据中的预览地址，再回退到存储文件的签名地址。
function previewUrlOf(metadata?: Record<string, unknown>): string | undefined {
    const value = metadata?.previewUrl;

    return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

// 优先使用资产声明的媒体类型，缺失时按内容类型兼容历史数据。
function assetMediaKind(asset: AssetWithStorage): AssetMediaKind {
    if (asset.kind === "image" || asset.kind === "video" || asset.kind === "audio") {
        return asset.kind;
    }
    if (asset.contentType?.startsWith("image/")) {
        return "image";
    }
    if (asset.contentType?.startsWith("video/")) {
        return "video";
    }
    if (asset.contentType?.startsWith("audio/")) {
        return "audio";
    }

    return "file";
}
