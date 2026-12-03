"use client";

import { useMemo, useState } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
    CheckRectangleIcon,
    DeleteIcon,
    ImageIcon,
    SearchErrorIcon,
    SoundIcon,
    UploadIcon,
    VideoIcon,
    ViewModuleIcon,
} from "tdesign-icons-react";
import { Alert, Button, Popconfirm, Upload } from "tdesign-react";

import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { useDebounce } from "@/hooks/utils/use-debounce";
import { useDownload } from "@/hooks/utils/use-download";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { creationModelsForFeature } from "@/modules/_workspace/_index/components/ai-chat-composer/chat-input-catalog";
import { type WorkspaceAsset, uploadWorkspaceAssets } from "@/modules/_workspace/_index/composables/_workspace-assets";
import {
    CREATION_CATALOG_QUERY_KEY,
    getCreationCatalog,
} from "@/modules/_workspace/_index/modules/create/composables/_generation";

import {
    ASSET_LIBRARY_QUERY_ROOT,
    assetMetadataText,
    assetSourceLabel,
    deleteWorkspaceAsset,
    fetchWorkspaceAssetFile,
    renameWorkspaceAsset,
} from "../composables/_library-data";
import { useWorkspaceAssetItemsQuery } from "../composables/_library-queries";
import { useAssetBatchSelection } from "../composables/use-asset-batch-selection";
import styles from "../styles/assets-view.module.css";
import { AssetCard } from "./asset-card";
import { AssetSourceIcon } from "./asset-source-badge";
import { FilePreviewDialog } from "./file-preview-dialog";
import { LibraryEmptyState } from "./library-empty-state";
import { LibraryHeader } from "./library-header";
import { LibraryInlineError, LibraryLoadingState, LibraryPagination } from "./library-state";
import { LibraryTextDialog } from "./library-text-dialog";
import { type LibraryFilterOption, LibraryToolbar } from "./library-toolbar";
import { MediaPreviewDialog } from "./media-preview-dialog";

type MediaKind = "audio" | "image" | "video";

type MediaLibraryProps = {
    kind: MediaKind;
};

type MediaSourceFilter = "all" | "chat" | "create" | "upload";

const MEDIA_KIND_ICONS = {
    audio: <SoundIcon size={20} />,
    image: <ImageIcon size={20} />,
    video: <VideoIcon size={20} />,
} as const;

const MEDIA_KIND_UPLOAD_ACCEPT: Record<MediaKind, string> = {
    audio: "audio/*",
    image: "image/*",
    video: "video/*",
};

function sourceFilterLabel(source: "creation" | "chat" | "upload") {
    return (
        <span className={styles.sourceOptionLabel}>
            <AssetSourceIcon size={14} source={source} />
            <span>{assetSourceLabel(source)}</span>
        </span>
    );
}

const SOURCE_FILTER_OPTIONS: readonly LibraryFilterOption[] = [
    {
        label: (
            <span className={styles.sourceOptionLabel}>
                <ViewModuleIcon size={14} />
                <span>全部</span>
            </span>
        ),
        value: "all",
    },
    { label: sourceFilterLabel("creation"), value: "create" },
    { label: sourceFilterLabel("chat"), value: "chat" },
    { label: sourceFilterLabel("upload"), value: "upload" },
];

const MEDIA_LIBRARY_CONFIG = {
    audio: {
        description: "展示当前工作区的音频资产，可以播放原文件或回到生成记录。",
        emptyDescription: "上传、创作或对话中产生的音频会显示在这里。",
        emptyTitle: "还没有音频资产",
        iconTone: "violet" as const,
        loadingLabel: "正在加载音频资产",
        searchPlaceholder: "搜索音频名称或描述",
        sourceLabel: "音频来源",
        title: "音频库",
        typeLabel: "音频",
    },
    image: {
        description: "展示当前工作区的图片资产，可以打开原文件、带入创作或回到生成记录。",
        emptyDescription: "上传、创作或对话中产生的图片会显示在这里。",
        emptyTitle: "还没有图片资产",
        iconTone: "brand" as const,
        loadingLabel: "正在加载图片资产",
        searchPlaceholder: "搜索图片名称或描述",
        sourceLabel: "图片来源",
        title: "图片库",
        typeLabel: "图片",
    },
    video: {
        description: "展示当前工作区的视频资产，可以播放原文件、带入创作或回到生成记录。",
        emptyDescription: "上传、创作或对话中产生的视频会显示在这里。",
        emptyTitle: "还没有视频资产",
        iconTone: "green" as const,
        loadingLabel: "正在加载视频资产",
        searchPlaceholder: "搜索视频名称或描述",
        sourceLabel: "视频来源",
        title: "视频库",
        typeLabel: "视频",
    },
} as const;

export function MediaLibrary({ kind }: MediaLibraryProps) {
    const config = MEDIA_LIBRARY_CONFIG[kind];
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const { download } = useDownload();
    const [source, setSource] = useState<MediaSourceFilter>("all");
    const [keyword, setKeyword] = useState("");
    const [previewAsset, setPreviewAsset] = useState<WorkspaceAsset | null>(null);
    const [renamingAsset, setRenamingAsset] = useState<WorkspaceAsset | null>(null);
    const [uploading, setUploading] = useState(false);
    const [batchPending, setBatchPending] = useState(false);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);
    const debouncedKeyword = useDebounce(keyword.trim(), 300);
    const sourceQuery = source === "create" ? "creation" : source;
    const assetsQuery = useWorkspaceAssetItemsQuery(kind, sourceQuery, debouncedKeyword);
    const catalogQuery = useQuery({
        queryKey: CREATION_CATALOG_QUERY_KEY,
        queryFn: getCreationCatalog,
        staleTime: 60_000,
    });
    const modelLabels = useMemo(() => {
        const models = creationModelsForFeature(catalogQuery.data, kind === "audio" ? "podcast" : kind);
        const labels = new Map<string, string>();

        for (const model of models) {
            if (model.label !== model.id) {
                labels.set(model.id, model.label);
            }
        }

        return labels;
    }, [catalogQuery.data, kind]);
    const items = assetsQuery.data?.pages.flatMap((page) => page.items) ?? [];
    const batch = useAssetBatchSelection(items);
    const filtered = source !== "all" || debouncedKeyword.length > 0;
    const errorMessage = assetsQuery.isError
        ? consoleErrorMessage(assetsQuery.error, `${config.typeLabel}资产加载失败，请稍后重试。`)
        : null;
    const modelLabelFor = (asset: WorkspaceAsset) => {
        const modelId = assetMetadataText(asset, "modelId");

        return modelId ? modelLabels.get(modelId) : undefined;
    };
    const resetFilters = () => {
        setSource("all");
        setKeyword("");
    };
    const refreshAssets = async () => {
        await queryClient.invalidateQueries({ queryKey: ASSET_LIBRARY_QUERY_ROOT });
    };
    const uploadSelected = async (files: File[]) => {
        if (files.length === 0 || uploading) {
            return;
        }

        setUploading(true);
        try {
            await uploadWorkspaceAssets(files, { module: "assets", source: "upload" });
            await refreshAssets();
            setSource("upload");
            setKeyword("");
            prompt.success({ content: `已上传 ${files.length} 个${config.typeLabel}文件。` });
        } catch (error) {
            await refreshAssets();
            prompt.error({ content: consoleErrorMessage(error, "上传失败，请稍后重试。") });
        } finally {
            setUploading(false);
        }
    };
    const deleteAsset = async (asset: WorkspaceAsset) => {
        try {
            await deleteWorkspaceAsset(asset.id);
            await refreshAssets();
            batch.removeIds([asset.id]);
            if (previewAsset?.id === asset.id) {
                setPreviewAsset(null);
            }
            prompt.success({ content: `已删除「${asset.name?.trim() || config.typeLabel}」。` });
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "删除失败，请稍后重试。") });
        }
    };
    const deleteSelected = async () => {
        const ids = [...batch.selectedIds];

        setBatchPending(true);
        try {
            const results = await Promise.allSettled(
                ids.map(async (id) => {
                    await deleteWorkspaceAsset(id);

                    return id;
                }),
            );
            const deletedIds = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
            const failedCount = results.length - deletedIds.length;

            await refreshAssets();
            batch.removeIds(deletedIds);
            if (previewAsset && deletedIds.includes(previewAsset.id)) {
                setPreviewAsset(null);
            }
            if (failedCount > 0) {
                prompt.warning({
                    content: `已删除 ${deletedIds.length} 个${config.typeLabel}，另有 ${failedCount} 个删除失败。`,
                });
            } else {
                prompt.success({ content: `已批量删除 ${deletedIds.length} 个${config.typeLabel}。` });
            }
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "批量删除失败，请稍后重试。") });
        } finally {
            setBatchPending(false);
        }
    };
    const downloadAsset = async (asset: WorkspaceAsset) => {
        const name = asset.name?.trim() || `未命名${config.typeLabel}`;

        setDownloadingId(asset.id);
        try {
            download(await fetchWorkspaceAssetFile(asset), name);
            prompt.success({ content: `已开始下载「${name}」。` });
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "下载失败，请稍后重试。") });
        } finally {
            setDownloadingId(null);
        }
    };
    const renameAsset = async (name: string): Promise<boolean> => {
        if (!renamingAsset) {
            return false;
        }

        try {
            await renameWorkspaceAsset(renamingAsset.id, name);
            await refreshAssets();
            prompt.success({ content: "名称已更新。" });
            return true;
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "重命名失败，请稍后重试。") });
            return false;
        }
    };

    return (
        <section aria-labelledby={`media-library-${kind}-title`} className={styles.library}>
            <LibraryHeader
                actions={
                    <>
                        <Upload
                            accept={MEDIA_KIND_UPLOAD_ACCEPT[kind]}
                            allowUploadDuplicateFile
                            autoUpload={false}
                            disabled={uploading}
                            fileListDisplay={() => null}
                            multiple
                            onSelectChange={(files) => void uploadSelected(files)}
                            theme="custom"
                        >
                            <Button
                                disabled={uploading}
                                icon={<UploadIcon />}
                                loading={uploading}
                                size="small"
                                theme="primary"
                            >
                                上传{config.typeLabel}
                            </Button>
                        </Upload>
                        <Button
                            aria-pressed={batch.selectionMode}
                            icon={<CheckRectangleIcon />}
                            onClick={batch.toggleSelectionMode}
                            size="small"
                            theme={batch.selectionMode ? "primary" : "default"}
                            variant="text"
                        >
                            {batch.selectionMode ? "退出批量管理" : "批量管理"}
                        </Button>
                    </>
                }
                description={config.description}
                icon={MEDIA_KIND_ICONS[kind]}
                id={`media-library-${kind}-title`}
                title={config.title}
                tone={config.iconTone}
            />

            <LibraryToolbar
                filterGroups={[
                    {
                        label: config.sourceLabel,
                        onChange: (value) => setSource(value as MediaSourceFilter),
                        options: SOURCE_FILTER_OPTIONS,
                        value: source,
                    },
                ]}
                keyword={keyword}
                onKeywordChange={setKeyword}
                searchPlaceholder={config.searchPlaceholder}
            />

            {batch.selectionMode ? (
                <Alert
                    className={styles.selectionBar}
                    message={
                        <span>
                            已选择 <strong>{batch.selectedIds.size}</strong> 个{config.typeLabel}
                        </span>
                    }
                    operation={
                        <div className={styles.selectionActions}>
                            <Button onClick={batch.toggleCurrent} size="small" variant="text">
                                {batch.allCurrentSelected ? "取消全选" : "全选当前"}
                            </Button>
                            <Popconfirm
                                cancelBtn="取消"
                                confirmBtn={{ content: "批量删除", theme: "danger" }}
                                content={`已选择 ${batch.selectedIds.size} 个${config.typeLabel}，删除后将无法恢复。`}
                                onConfirm={() => void deleteSelected()}
                                placement="top"
                                theme="danger"
                            >
                                <Button
                                    disabled={batch.selectedIds.size === 0 || batchPending}
                                    icon={<DeleteIcon />}
                                    loading={batchPending}
                                    size="small"
                                    theme="danger"
                                    variant="outline"
                                >
                                    批量删除
                                </Button>
                            </Popconfirm>
                        </div>
                    }
                    theme="info"
                />
            ) : null}

            {errorMessage && items.length === 0 ? (
                <LibraryEmptyState
                    actionLabel="重试"
                    alert
                    description={errorMessage}
                    icon={<SearchErrorIcon size={28} />}
                    onAction={() => void assetsQuery.refetch()}
                    title={`${config.typeLabel}资产加载失败`}
                />
            ) : assetsQuery.isPending ? (
                <LibraryLoadingState label={config.loadingLabel} />
            ) : items.length === 0 ? (
                <LibraryEmptyState
                    actionLabel={filtered ? "清空筛选" : undefined}
                    dashed
                    description={
                        filtered
                            ? `当前来源或关键词下还没有${config.typeLabel}，清空筛选后再看看。`
                            : config.emptyDescription
                    }
                    icon={
                        filtered ? (
                            <SearchErrorIcon size={28} />
                        ) : kind === "image" ? (
                            <ImageIcon size={30} />
                        ) : kind === "video" ? (
                            <VideoIcon size={30} />
                        ) : (
                            <SoundIcon size={30} />
                        )
                    }
                    iconTone={config.iconTone}
                    onAction={filtered ? resetFilters : undefined}
                    title={filtered ? `没有找到匹配的${config.typeLabel}` : config.emptyTitle}
                />
            ) : (
                <>
                    {errorMessage ? (
                        <LibraryInlineError
                            message={errorMessage}
                            onRetry={() => void assetsQuery.refetch()}
                            retrying={assetsQuery.isFetching}
                        />
                    ) : null}
                    <div className={styles.assetGrid}>
                        {items.map((asset) => (
                            <AssetCard
                                asset={asset}
                                downloading={downloadingId === asset.id}
                                key={asset.id}
                                modelLabel={modelLabelFor(asset)}
                                onDelete={deleteAsset}
                                onDownload={(target) => void downloadAsset(target)}
                                onOpen={batch.selectionMode ? undefined : setPreviewAsset}
                                onRename={setRenamingAsset}
                                onToggleSelect={() => batch.toggle(asset.id)}
                                selected={batch.selectedIds.has(asset.id)}
                                selectionMode={batch.selectionMode}
                            />
                        ))}
                    </div>
                    <LibraryPagination
                        hasNextPage={assetsQuery.hasNextPage}
                        loading={assetsQuery.isFetchingNextPage}
                        onLoadMore={() => void assetsQuery.fetchNextPage()}
                    />
                </>
            )}
            {previewAsset ? (
                previewAsset.kind === "audio" ? (
                    <FilePreviewDialog
                        asset={previewAsset}
                        downloading={downloadingId === previewAsset.id}
                        onClose={() => setPreviewAsset(null)}
                        onDownload={(target) => void downloadAsset(target)}
                    />
                ) : (
                    <MediaPreviewDialog
                        asset={previewAsset}
                        downloading={downloadingId === previewAsset.id}
                        modelLabel={modelLabelFor(previewAsset)}
                        onClose={() => setPreviewAsset(null)}
                        onDelete={deleteAsset}
                        onDownload={(target) => void downloadAsset(target)}
                        onRename={setRenamingAsset}
                    />
                )
            ) : null}
            {renamingAsset ? (
                <LibraryTextDialog
                    description={`修改后只影响${config.typeLabel}库中的显示名称。`}
                    initialValue={renamingAsset.name?.trim() ?? ""}
                    key={renamingAsset.id}
                    label="名称"
                    onClose={() => setRenamingAsset(null)}
                    onSubmit={renameAsset}
                    placeholder={`输入${config.typeLabel}名称`}
                    title={`重命名${config.typeLabel}`}
                />
            ) : null}
        </section>
    );
}
