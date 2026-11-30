"use client";

import { useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { AddIcon, LightbulbIcon, SearchErrorIcon } from "tdesign-icons-react";
import { Button, Dialog } from "tdesign-react";

import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatCount } from "@/modules/_workspace/_console/composables/_format";

import {
    ASSET_LIBRARY_QUERY_ROOT,
    WORKSPACE_MEMORY_LAYERS,
    type WorkspaceMemory,
    type WorkspaceMemoryLayer,
    type WorkspaceMemoryLayerFilter,
    createWorkspaceMemory,
    deleteWorkspaceMemory,
    updateWorkspaceMemory,
    workspaceMemoriesQueryKey,
} from "../composables/_library-data";
import { useWorkspaceMemoriesQuery } from "../composables/_library-queries";
import styles from "../styles/assets-view.module.css";
import { LibraryEmptyState } from "./library-empty-state";
import { LibraryHeader } from "./library-header";
import { LibraryInlineError, LibraryLoadingState } from "./library-state";
import { LibraryTextDialog } from "./library-text-dialog";
import { type LibraryFilterOption, LibraryToolbar } from "./library-toolbar";
import { MemoryCreateDialog } from "./memory-create-dialog";
import { MemoryDetailDrawer } from "./memory-detail-drawer";
import { MemoryMap } from "./memory-map";

type MemoryListData = {
    items: WorkspaceMemory[];
};

const MEMORY_LAYER_OPTIONS: readonly LibraryFilterOption[] = [
    { label: "全部", value: "all" },
    ...WORKSPACE_MEMORY_LAYERS.map((layer) => ({ label: layer, value: layer })),
];

export function MemoryLibrary() {
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const [layer, setLayer] = useState<WorkspaceMemoryLayerFilter>("all");
    const [keyword, setKeyword] = useState("");
    const [createOpen, setCreateOpen] = useState(false);
    const [createLayer, setCreateLayer] = useState<WorkspaceMemoryLayer>("L2");
    const [editingMemory, setEditingMemory] = useState<WorkspaceMemory | null>(null);
    const [removeTarget, setRemoveTarget] = useState<WorkspaceMemory | null>(null);
    const [removing, setRemoving] = useState(false);
    const [selectedMemory, setSelectedMemory] = useState<WorkspaceMemory | null>(null);
    const memoriesQuery = useWorkspaceMemoriesQuery("all");
    const memories = memoriesQuery.data?.items ?? [];
    const needle = keyword.trim().toLowerCase();
    const searchedMemories = needle ? memories.filter((memory) => memoryMatches(memory, needle)) : memories;
    const matchedMemories =
        layer === "all" ? searchedMemories : searchedMemories.filter((memory) => memory.layer === layer);
    const filtered = layer !== "all" || needle.length > 0;
    const searchMiss = needle.length > 0 && matchedMemories.length === 0;
    const errorMessage = memoriesQuery.isError
        ? consoleErrorMessage(memoriesQuery.error, "记忆加载失败，请稍后重试。")
        : null;
    const resetFilters = () => {
        setLayer("all");
        setKeyword("");
    };
    const openCreate = (initialLayer: WorkspaceMemoryLayer = "L2") => {
        setCreateLayer(initialLayer);
        setCreateOpen(true);
    };
    const refreshMemories = async () => {
        await queryClient.invalidateQueries({ queryKey: ASSET_LIBRARY_QUERY_ROOT });
    };
    const createMemory = async (input: { content: string; layer: string; memoryType: string }): Promise<boolean> => {
        try {
            await createWorkspaceMemory(input);
            await refreshMemories();
            setLayer("all");
            setKeyword("");
            prompt.success({ content: "记忆已添加。" });
            return true;
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "添加记忆失败，请稍后重试。") });
            return false;
        }
    };
    const editMemory = async (content: string): Promise<boolean> => {
        if (!editingMemory) {
            return false;
        }

        try {
            await updateWorkspaceMemory(editingMemory.id, { content });
            await refreshMemories();
            prompt.success({ content: "记忆已更新。" });
            return true;
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "更新记忆失败，请稍后重试。") });
            return false;
        }
    };
    const removeMemory = async (memory: WorkspaceMemory): Promise<boolean> => {
        const queryKey = workspaceMemoriesQueryKey("all");
        const previous = queryClient.getQueryData<MemoryListData>(queryKey);
        queryClient.setQueryData<MemoryListData>(queryKey, (current) =>
            current ? { items: current.items.filter((item) => item.id !== memory.id) } : current,
        );
        if (selectedMemory?.id === memory.id) {
            setSelectedMemory(null);
        }

        try {
            await deleteWorkspaceMemory(memory.id);
            if (editingMemory?.id === memory.id) {
                setEditingMemory(null);
            }
            prompt.success({ content: "已从 DANS 长期记忆中移除" });
            void queryClient.invalidateQueries({ queryKey: ASSET_LIBRARY_QUERY_ROOT });
            return true;
        } catch (error) {
            if (previous) {
                queryClient.setQueryData(queryKey, previous);
            }
            prompt.error({ content: consoleErrorMessage(error, "遗忘失败，请稍后重试。") });
            return false;
        }
    };
    const confirmRemoveMemory = (memory: WorkspaceMemory) => {
        setRemoveTarget(memory);
    };
    const handleRemoveConfirm = async () => {
        if (!removeTarget) {
            return;
        }

        setRemoving(true);
        const removed = await removeMemory(removeTarget);
        setRemoving(false);

        if (removed) {
            setRemoveTarget(null);
        }
    };
    const editMemoryFromDetail = (memory: WorkspaceMemory) => {
        setSelectedMemory(null);
        setEditingMemory(memory);
    };

    return (
        <section aria-labelledby="memory-library-title" className={styles.library}>
            <LibraryHeader
                actions={
                    <Button icon={<AddIcon />} onClick={() => openCreate()} size="small" theme="primary">
                        添加记忆
                    </Button>
                }
                description="DANS 从对话与创作中观察到的习惯，按 L1 至 L3 分层沉淀并自动关联。"
                icon={<LightbulbIcon size={20} />}
                id="memory-library-title"
                meta={
                    filtered
                        ? `${formatCount(matchedMemories.length)} / ${formatCount(memories.length)} 条`
                        : `${formatCount(memories.length)} 条`
                }
                title="DANS 记忆"
                tone="warm"
            />

            <LibraryToolbar
                filterGroups={[
                    {
                        label: "记忆层级",
                        onChange: (value) => setLayer(value as WorkspaceMemoryLayerFilter),
                        options: MEMORY_LAYER_OPTIONS,
                        value: layer,
                    },
                ]}
                keyword={keyword}
                onKeywordChange={setKeyword}
                searchPlaceholder="搜索摘要或内容"
            />

            {errorMessage && memories.length === 0 ? (
                <LibraryEmptyState
                    actionLabel="重试"
                    alert
                    description={errorMessage}
                    icon={<SearchErrorIcon size={28} />}
                    onAction={() => void memoriesQuery.refetch()}
                    title="记忆加载失败"
                />
            ) : memoriesQuery.isPending ? (
                <LibraryLoadingState label="正在加载记忆" />
            ) : memories.length === 0 ? (
                <LibraryEmptyState
                    actionLabel={filtered ? "清空筛选" : undefined}
                    dashed
                    description={
                        filtered
                            ? "当前层级或关键词下还没有记忆，清空筛选后再看看。"
                            : "DANS 保存的偏好、事实与项目背景会显示在这里。"
                    }
                    icon={filtered ? <SearchErrorIcon size={28} /> : <LightbulbIcon size={30} />}
                    iconTone="warm"
                    onAction={filtered ? resetFilters : undefined}
                    title={filtered ? "没有找到匹配的记忆" : "还没有记忆"}
                />
            ) : searchMiss ? (
                <LibraryEmptyState
                    actionLabel="清空筛选"
                    description="当前层级下没有匹配关键词的记忆，换个词或清空筛选再看看。"
                    icon={<SearchErrorIcon size={28} />}
                    onAction={resetFilters}
                    title="没有找到匹配的记忆"
                />
            ) : (
                <>
                    {errorMessage ? (
                        <LibraryInlineError
                            message={errorMessage}
                            onRetry={() => void memoriesQuery.refetch()}
                            retrying={memoriesQuery.isFetching}
                        />
                    ) : null}
                    <MemoryMap
                        key={`${layer}:${needle}`}
                        memories={searchedMemories}
                        onCreate={openCreate}
                        onDelete={confirmRemoveMemory}
                        onEdit={editMemoryFromDetail}
                        onLayerChange={setLayer}
                        onOpen={setSelectedMemory}
                        visibleLayer={layer}
                    />
                </>
            )}
            {createOpen ? (
                <MemoryCreateDialog
                    initialLayer={createLayer}
                    onClose={() => setCreateOpen(false)}
                    onSubmit={createMemory}
                />
            ) : null}
            {editingMemory ? (
                <LibraryTextDialog
                    description="修改后，DANS 后续对话会立即使用新的记忆内容。"
                    initialValue={editingMemory.content?.trim() || editingMemory.summary?.trim() || ""}
                    key={editingMemory.id}
                    label="记忆内容"
                    maxLength={600}
                    multiline
                    onClose={() => setEditingMemory(null)}
                    onSubmit={editMemory}
                    title="编辑记忆"
                />
            ) : null}
            {selectedMemory ? (
                <MemoryDetailDrawer
                    memory={selectedMemory}
                    onClose={() => setSelectedMemory(null)}
                    onDelete={confirmRemoveMemory}
                    onEdit={editMemoryFromDetail}
                />
            ) : null}
            <Dialog
                attach="body"
                cancelBtn="取消"
                closeOnEscKeydown={!removing}
                closeOnOverlayClick={false}
                confirmBtn={{ content: "确认遗忘", theme: "danger" }}
                confirmLoading={removing}
                destroyOnClose
                header="遗忘记忆"
                onCancel={() => {
                    if (!removing) {
                        setRemoveTarget(null);
                    }
                }}
                onClose={() => {
                    if (!removing) {
                        setRemoveTarget(null);
                    }
                }}
                onConfirm={() => void handleRemoveConfirm()}
                placement="center"
                theme="danger"
                visible={Boolean(removeTarget)}
                width={480}
            >
                <div className={styles.memoryForgetDialog}>
                    <p>DANS 将永久遗忘这条记忆，这可能会影响后续生成的效果。确认遗忘吗？</p>
                    {removeTarget ? (
                        <div className={styles.memoryForgetTarget}>
                            {removeTarget.summary?.trim() || removeTarget.content?.trim() || "未命名记忆"}
                        </div>
                    ) : null}
                </div>
            </Dialog>
        </section>
    );
}

function memoryMatches(memory: WorkspaceMemory, keyword: string): boolean {
    return [memory.summary, memory.content, memory.canonicalKey].some((value) =>
        value ? value.toLowerCase().includes(keyword) : false,
    );
}
