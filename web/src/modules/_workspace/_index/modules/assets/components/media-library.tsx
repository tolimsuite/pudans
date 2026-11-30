"use client";

import { useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import {
    CheckRectangleIcon,
    DeleteIcon,
    ImageIcon,
    SearchErrorIcon,
    VideoIcon,
    ViewModuleIcon,
} from "tdesign-icons-react";
import { Alert, Button } from "tdesign-react";

import { confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { useDebounce } from "@/hooks/utils/use-debounce";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatCount } from "@/modules/_workspace/_console/composables/_format";
import type { WorkspaceAsset } from "@/modules/_workspace/_index/composables/_workspace-assets";

import {
    ASSET_LIBRARY_QUERY_ROOT,
    assetSourceLabel,
    deleteWorkspaceAsset,
    renameWorkspaceAsset,
    workspaceAssetKindCount,
} from "../composables/_library-data";
import { useWorkspaceAssetFacetsQuery, useWorkspaceAssetItemsQuery } from "../composables/_library-queries";
import styles from "../styles/assets-view.module.css";
import { AssetCard } from "./asset-card";
import { AssetSourceIcon } from "./asset-source-badge";
import { LibraryEmptyState } from "./library-empty-state";
import { LibraryHeader } from "./library-header";
import { LibraryInlineError, LibraryLoadingState, LibraryPagination } from "./library-state";
import { LibraryTextDialog } from "./library-text-dialog";
import { type LibraryFilterOption, LibraryToolbar } from "./library-toolbar";
import { MediaPreviewDialog } from "./media-preview-dialog";

type MediaLibraryProps = {
    kind: "image" | "video";
};

type MediaSourceFilter = "all" | "chat" | "create" | "upload";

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
    image: {
        description: "展示当前工作区的图片资产，可以打开原文件或回到生成记录。",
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
        description: "展示当前工作区的视频资产，可以播放原文件或回到生成记录。",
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
    const [source, setSource] = useState<MediaSourceFilter>("all");
    const [keyword, setKeyword] = useState("");
    const [previewAsset, setPreviewAsset] = useState<WorkspaceAsset | null>(null);
    const [renamingAsset, setRenamingAsset] = useState<WorkspaceAsset | null>(null);
    const [batchMode, setBatchMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
    const [batchPending, setBatchPending] = useState(false);
    const debouncedKeyword = useDebounce(keyword.trim(), 300);
    const sourceQuery = source === "create" ? "creation" : source;
    const assetsQuery = useWorkspaceAssetItemsQuery(kind, sourceQuery, debouncedKeyword);
    const facetsQuery = useWorkspaceAssetFacetsQuery();
    const items = assetsQuery.data?.pages.flatMap((page) => page.items) ?? [];
    const kindCount = workspaceAssetKindCount(facetsQuery.data, [kind]);
    const filtered = source !== "all" || debouncedKeyword.length > 0;
    const errorMessage = assetsQuery.isError
        ? consoleErrorMessage(assetsQuery.error, `${config.typeLabel}资产加载失败，请稍后重试。`)
        : null;
    const resetFilters = () => {
        setSource("all");
        setKeyword("");
    };
    const allCurrentSelected = items.length > 0 && items.every((asset) => selectedIds.has(asset.id));
    const toggleSelection = (asset: WorkspaceAsset) => {
        setSelectedIds((current) => {
            const next = new Set(current);

            if (next.has(asset.id)) {
                next.delete(asset.id);
            } else {
                next.add(asset.id);
            }

            return next;
        });
    };
    const toggleCurrentSelection = () => {
        setSelectedIds((current) => {
            const next = new Set(current);

            for (const asset of items) {
                if (allCurrentSelected) {
                    next.delete(asset.id);
                } else {
                    next.add(asset.id);
                }
            }

            return next;
        });
    };
    const refreshAssets = async () => {
        await queryClient.invalidateQueries({ queryKey: ASSET_LIBRARY_QUERY_ROOT });
    };
    const deleteAsset = async (asset: WorkspaceAsset) => {
        try {
            await deleteWorkspaceAsset(asset.id);
            await refreshAssets();
            setSelectedIds((current) => {
                const next = new Set(current);
                next.delete(asset.id);
                return next;
            });
            if (previewAsset?.id === asset.id) {
                setPreviewAsset(null);
            }
            prompt.success({ content: `已删除「${asset.name?.trim() || config.typeLabel}」。` });
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "删除失败，请稍后重试。") });
        }
    };
    const confirmDeleteAsset = (asset: WorkspaceAsset) => {
        confirmGlobalDialog({
            confirmText: "删除",
            content: `删除「${asset.name?.trim() || `未命名${config.typeLabel}`}」后将无法恢复。`,
            danger: true,
            onConfirm: () => void deleteAsset(asset),
            title: `删除${config.typeLabel}`,
        });
    };
    const deleteSelected = async () => {
        const ids = [...selectedIds];

        setBatchPending(true);
        try {
            await Promise.all(ids.map((id) => deleteWorkspaceAsset(id)));
            await refreshAssets();
            setSelectedIds(new Set());
            if (previewAsset && ids.includes(previewAsset.id)) {
                setPreviewAsset(null);
            }
            prompt.success({ content: `已批量删除 ${ids.length} 个${config.typeLabel}。` });
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "批量删除失败，请稍后重试。") });
        } finally {
            setBatchPending(false);
        }
    };
    const confirmBatchDelete = () => {
        if (selectedIds.size === 0) {
            return;
        }

        confirmGlobalDialog({
            confirmText: "批量删除",
            content: `已选择 ${selectedIds.size} 个${config.typeLabel}，删除后将无法恢复。`,
            danger: true,
            onConfirm: () => void deleteSelected(),
            title: "批量删除",
        });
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
                    <Button
                        aria-pressed={batchMode}
                        icon={<CheckRectangleIcon />}
                        onClick={() => {
                            setBatchMode((current) => !current);
                            setSelectedIds(new Set());
                        }}
                        size="small"
                        theme={batchMode ? "primary" : "default"}
                        variant="outline"
                    >
                        {batchMode ? "退出批量管理" : "批量管理"}
                    </Button>
                }
                description={config.description}
                icon={kind === "image" ? <ImageIcon size={20} /> : <VideoIcon size={20} />}
                id={`media-library-${kind}-title`}
                meta={kindCount === null ? undefined : `${formatCount(kindCount)} 项`}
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

            {batchMode ? (
                <Alert
                    className={styles.selectionBar}
                    message={
                        <span>
                            已选择 <strong>{selectedIds.size}</strong> 个{config.typeLabel}
                        </span>
                    }
                    operation={
                        <div className={styles.selectionActions}>
                            <Button onClick={toggleCurrentSelection} size="small" variant="text">
                                {allCurrentSelected ? "取消全选" : "全选当前"}
                            </Button>
                            <Button
                                disabled={selectedIds.size === 0 || batchPending}
                                icon={<DeleteIcon />}
                                loading={batchPending}
                                onClick={confirmBatchDelete}
                                size="small"
                                theme="danger"
                                variant="outline"
                            >
                                批量删除
                            </Button>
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
                        ) : (
                            <VideoIcon size={30} />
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
                                key={asset.id}
                                onDelete={confirmDeleteAsset}
                                onOpen={batchMode ? undefined : setPreviewAsset}
                                onRename={setRenamingAsset}
                                onToggleSelect={() => toggleSelection(asset)}
                                selected={selectedIds.has(asset.id)}
                                selectionMode={batchMode}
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
                <MediaPreviewDialog
                    asset={previewAsset}
                    onClose={() => setPreviewAsset(null)}
                    onDelete={confirmDeleteAsset}
                    onRename={setRenamingAsset}
                />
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
