"use client";

import { useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { AddIcon, FolderIcon, SearchErrorIcon } from "tdesign-icons-react";
import { Button } from "tdesign-react";

import { confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { useDebounce } from "@/hooks/utils/use-debounce";
import { useDownload } from "@/hooks/utils/use-download";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatCount } from "@/modules/_workspace/_console/composables/_format";
import {
    type WorkspaceAsset,
    getWorkspaceAssetDownloadUrl,
    uploadWorkspaceAssets,
} from "@/modules/_workspace/_index/composables/_workspace-assets";

import {
    ASSET_LIBRARY_QUERY_ROOT,
    assetKindLabel,
    deleteWorkspaceAsset,
    workspaceAssetKindCount,
} from "../composables/_library-data";
import { useWorkspaceAssetFacetsQuery, useWorkspaceAssetItemsQuery } from "../composables/_library-queries";
import styles from "../styles/assets-view.module.css";
import { AssetCard } from "./asset-card";
import { AssetUploadDialog } from "./asset-upload-dialog";
import { FilePreviewDialog } from "./file-preview-dialog";
import { LibraryEmptyState } from "./library-empty-state";
import { LibraryHeader } from "./library-header";
import { LibraryInlineError, LibraryLoadingState, LibraryPagination } from "./library-state";
import { type LibraryFilterOption, LibraryToolbar } from "./library-toolbar";

const FILE_KINDS = ["audio", "document", "other"] as const;

type FileKind = (typeof FILE_KINDS)[number];
type FileKindFilter = FileKind | "all";

const FILE_KIND_OPTIONS: readonly LibraryFilterOption[] = [
    { label: "全部", value: "all" },
    ...FILE_KINDS.map((kind) => ({ label: assetKindLabel(kind), value: kind })),
];

export function AssetLibrary() {
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const { download } = useDownload();
    const [kind, setKind] = useState<FileKindFilter>("all");
    const [keyword, setKeyword] = useState("");
    const [uploadOpen, setUploadOpen] = useState(false);
    const [previewAsset, setPreviewAsset] = useState<WorkspaceAsset | null>(null);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);
    const debouncedKeyword = useDebounce(keyword.trim(), 300);
    const audioQuery = useWorkspaceAssetItemsQuery(
        "audio",
        "all",
        debouncedKeyword,
        kind === "all" || kind === "audio",
    );
    const documentQuery = useWorkspaceAssetItemsQuery(
        "document",
        "all",
        debouncedKeyword,
        kind === "all" || kind === "document",
    );
    const otherQuery = useWorkspaceAssetItemsQuery(
        "other",
        "all",
        debouncedKeyword,
        kind === "all" || kind === "other",
    );
    const facetsQuery = useWorkspaceAssetFacetsQuery();
    const queryByKind = { audio: audioQuery, document: documentQuery, other: otherQuery } as const;
    const activeQueries = kind === "all" ? [audioQuery, documentQuery, otherQuery] : [queryByKind[kind]];
    const items = sortAssets(activeQueries.flatMap((query) => query.data?.pages.flatMap((page) => page.items) ?? []));
    const totalCount = workspaceAssetKindCount(facetsQuery.data, kind === "all" ? FILE_KINDS : [kind]);
    const filtered = kind !== "all" || debouncedKeyword.length > 0;
    const failedQuery = activeQueries.find((query) => query.isError);
    const errorMessage = failedQuery ? consoleErrorMessage(failedQuery.error, "文件资产加载失败，请稍后重试。") : null;
    const loading = activeQueries.every((query) => query.isPending);
    const hasNextPage = activeQueries.some((query) => query.hasNextPage);
    const fetchingMore = activeQueries.some((query) => query.isFetchingNextPage);
    const retrying = activeQueries.some((query) => query.isFetching);
    const resetFilters = () => {
        setKind("all");
        setKeyword("");
    };
    const retry = () => {
        void Promise.all(activeQueries.filter((query) => query.isError).map((query) => query.refetch()));
    };
    const loadMore = () => {
        void Promise.all(activeQueries.filter((query) => query.hasNextPage).map((query) => query.fetchNextPage()));
    };
    const refreshAssets = async () => {
        await queryClient.invalidateQueries({ queryKey: ASSET_LIBRARY_QUERY_ROOT });
    };
    const uploadAsset = async (files: File[]): Promise<boolean> => {
        try {
            await uploadWorkspaceAssets(files, { module: "assets", source: "upload" });
            await refreshAssets();
            setKind("all");
            setKeyword("");
            prompt.success({ content: `已上传 ${files.length} 个文件。` });
            return true;
        } catch (error) {
            await refreshAssets();
            prompt.error({ content: consoleErrorMessage(error, "上传失败，请稍后重试。") });
            return false;
        }
    };
    const deleteAsset = async (asset: WorkspaceAsset) => {
        try {
            await deleteWorkspaceAsset(asset.id);
            await refreshAssets();
            prompt.success({ content: `已删除「${asset.name?.trim() || "未命名文件"}」。` });
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "删除失败，请稍后重试。") });
        }
    };
    const confirmDeleteAsset = (asset: WorkspaceAsset) => {
        confirmGlobalDialog({
            confirmText: "删除",
            content: `删除「${asset.name?.trim() || "未命名文件"}」后将无法恢复。`,
            danger: true,
            onConfirm: () => void deleteAsset(asset),
            title: "删除文件",
        });
    };
    const downloadAsset = async (asset: WorkspaceAsset) => {
        const name = asset.name?.trim() || "未命名文件";

        if (!asset.storageFileId) {
            prompt.error({ content: "该文件没有关联存储文件，无法下载。" });
            return;
        }

        setDownloadingId(asset.id);

        try {
            const url = await getWorkspaceAssetDownloadUrl(asset.storageFileId);
            const response = await fetch(url);

            if (!response.ok) {
                throw new Error(`下载请求失败（${response.status}）`);
            }

            download(await response.blob(), name);
            prompt.success({ content: `已开始下载「${name}」。` });
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "下载失败，请稍后重试。") });
        } finally {
            setDownloadingId(null);
        }
    };

    return (
        <section aria-labelledby="asset-library-title" className={styles.library}>
            <LibraryHeader
                actions={
                    <Button icon={<AddIcon />} onClick={() => setUploadOpen(true)} size="small" theme="primary">
                        上传文件
                    </Button>
                }
                description="查看当前工作区的音频、文档与其他文件，可打开原文件或回到生成记录。"
                icon={<FolderIcon size={20} />}
                id="asset-library-title"
                meta={totalCount === null ? undefined : `${formatCount(totalCount)} 项`}
                title="文件资产"
                tone="brand"
            />

            <LibraryToolbar
                filterGroups={[
                    {
                        label: "文件类型",
                        onChange: (value) => setKind(value as FileKindFilter),
                        options: FILE_KIND_OPTIONS,
                        value: kind,
                    },
                ]}
                keyword={keyword}
                onKeywordChange={setKeyword}
                searchPlaceholder="搜索文件名或描述"
            />

            {errorMessage && items.length === 0 ? (
                <LibraryEmptyState
                    actionLabel="重试"
                    alert
                    description={errorMessage}
                    icon={<SearchErrorIcon size={28} />}
                    onAction={retry}
                    title="文件资产加载失败"
                />
            ) : loading ? (
                <LibraryLoadingState label="正在加载文件资产" />
            ) : items.length === 0 ? (
                <LibraryEmptyState
                    actionLabel={filtered ? "清空筛选" : undefined}
                    dashed
                    description={
                        filtered
                            ? "当前文件类型或关键词下还没有文件，清空筛选后再看看。"
                            : "上传、创作或对话中产生的音频、文档与其他文件会显示在这里。"
                    }
                    icon={filtered ? <SearchErrorIcon size={28} /> : <FolderIcon size={30} />}
                    onAction={filtered ? resetFilters : undefined}
                    title={filtered ? "没有找到匹配的文件" : "还没有文件资产"}
                />
            ) : (
                <>
                    {errorMessage ? (
                        <LibraryInlineError message={errorMessage} onRetry={retry} retrying={retrying} />
                    ) : null}
                    <div className={styles.assetGrid}>
                        {items.map((asset) => (
                            <AssetCard
                                asset={asset}
                                downloading={downloadingId === asset.id}
                                key={asset.id}
                                onDelete={confirmDeleteAsset}
                                onDownload={(target) => void downloadAsset(target)}
                                onOpen={setPreviewAsset}
                            />
                        ))}
                    </div>
                    <LibraryPagination hasNextPage={hasNextPage} loading={fetchingMore} onLoadMore={loadMore} />
                </>
            )}
            {uploadOpen ? <AssetUploadDialog onClose={() => setUploadOpen(false)} onSubmit={uploadAsset} /> : null}
            {previewAsset ? (
                <FilePreviewDialog
                    asset={previewAsset}
                    downloading={downloadingId === previewAsset.id}
                    onClose={() => setPreviewAsset(null)}
                    onDownload={(target) => void downloadAsset(target)}
                />
            ) : null}
        </section>
    );
}

// 更新时间倒序，时间相同按 id 稳定排序避免列表抖动。
function sortAssets(assets: WorkspaceAsset[]): WorkspaceAsset[] {
    return assets.sort((left, right) => {
        const timeDelta = assetTimestamp(right) - assetTimestamp(left);

        return timeDelta !== 0 ? timeDelta : left.id.localeCompare(right.id);
    });
}

// 缺少或非法时间按最早处理，保证未知时间排到末尾。
function assetTimestamp(asset: WorkspaceAsset): number {
    const value = asset.updatedAt ?? asset.createdAt;
    const parsed = value ? Date.parse(value) : Number.NaN;

    return Number.isNaN(parsed) ? 0 : parsed;
}
