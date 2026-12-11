"use client";

import { useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { FolderSearch } from "lucide-react";
import { Checkbox, Input, Loading, Tag } from "tdesign-react";

import { GlobalDialog } from "@/components/ui/global-dialog";
import { formatBytes } from "@/modules/_workspace/_console/composables/_format";
import { assetKindLabel } from "@/modules/_workspace/_index/modules/assets/composables/_library-data";

import { type WorkspaceAsset, listWorkspaceAssets } from "../../composables/_workspace-assets";
import styles from "../../styles/ai-chat-composer.module.css";

const PROJECT_ASSET_LIMIT = 100;

const PROJECT_ASSETS_QUERY_KEY = "conversation-project-assets";

type ConversationProjectAssetsDialogProps = {
    onClose: () => void;
    onConfirm: (assets: WorkspaceAsset[]) => void;
    open: boolean;
    selected: WorkspaceAsset[];
};

export function ConversationProjectAssetsDialog({
    onClose,
    onConfirm,
    open,
    selected,
}: ConversationProjectAssetsDialogProps) {
    const [keyword, setKeyword] = useState("");
    const [selection, setSelection] = useState<Map<string, WorkspaceAsset>>(
        () => new Map(selected.map((asset) => [asset.id, asset])),
    );
    const query = useQuery({
        queryFn: () => listWorkspaceAssets({ limit: PROJECT_ASSET_LIMIT, q: keyword }),
        queryKey: [PROJECT_ASSETS_QUERY_KEY, keyword],
        staleTime: 30_000,
    });

    const toggle = (asset: WorkspaceAsset) => {
        setSelection((current) => {
            const next = new Map(current);

            if (next.has(asset.id)) {
                next.delete(asset.id);
            } else {
                next.set(asset.id, asset);
            }

            return next;
        });
    };

    const assets = query.data?.items ?? [];

    return (
        <GlobalDialog
            cancelText="取消"
            confirmText="确定"
            onClose={onClose}
            onConfirm={() => onConfirm([...selection.values()])}
            open={open}
            title="选择资料库文件"
            width={560}
        >
            <div className={styles.projectAssetsDialog}>
                <Input
                    onChange={(value) => setKeyword(String(value))}
                    placeholder="搜索资料库文件"
                    prefixIcon={<FolderSearch size={16} strokeWidth={1.8} />}
                    value={keyword}
                />
                {query.isPending ? (
                    <div className={styles.projectAssetsState}>
                        <Loading size="small" />
                        正在加载资料库…
                    </div>
                ) : query.isError ? (
                    <div className={styles.projectAssetsState}>
                        资料库加载失败。
                        <button onClick={() => void query.refetch()} type="button">
                            重试
                        </button>
                    </div>
                ) : assets.length === 0 ? (
                    <div className={styles.projectAssetsState}>
                        {keyword.trim() ? "没有匹配的资料库文件。" : "资料库还没有文件，可先通过工作目录添加本地文件。"}
                    </div>
                ) : (
                    <div className={styles.projectAssetsList}>
                        {assets.map((asset) => (
                            <div className={styles.projectAssetsRow} key={asset.id}>
                                <Checkbox checked={selection.has(asset.id)} onChange={() => toggle(asset)}>
                                    <span className={styles.projectAssetsName}>{asset.name ?? asset.id}</span>
                                </Checkbox>
                                <Tag size="small" variant="light">
                                    {assetKindLabel(asset.kind)}
                                </Tag>
                                {asset.size ? (
                                    <span className={styles.projectAssetsSize}>{formatBytes(asset.size)}</span>
                                ) : null}
                            </div>
                        ))}
                        {query.data?.nextCursor ? (
                            <span className={styles.projectAssetsHint}>
                                仅显示前 {PROJECT_ASSET_LIMIT} 个文件，可输入关键字继续查找。
                            </span>
                        ) : null}
                    </div>
                )}
                <span className={styles.projectAssetsHint}>已选择 {selection.size} 个文件</span>
            </div>
        </GlobalDialog>
    );
}
