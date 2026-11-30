"use client";

import { useState } from "react";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Drawer, Tag, Tooltip } from "tdesign-react";

import { confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";

import { CopyableIdentifier } from "../../../../components/copyable-identifier";
import { DescriptionGrid } from "../../../../components/description-grid";
import { EmptyValue } from "../../../../components/empty-value";
import { consoleErrorMessage } from "../../../../composables/_errors";
import { formatCount, formatDateTime, formatPercent } from "../../../../composables/_format";
import { type MemoryPoolItem, publishMemory } from "../../composables/_dans";
import { memoryLayerLabel, memorySafetyMeta, memoryStatusMeta, memoryTypeLabel } from "../composables/_memory-display";
import { MemoryReviewDialog } from "./memory-review-dialog";

type MemoryDetailDrawerProps = {
    memory: MemoryPoolItem;
    onClose: () => void;
    poolStatus: string;
};

// 详情只读取列表行快照，避免为查看重复请求记忆详情接口。
export function MemoryDetailDrawer({ memory, onClose, poolStatus }: MemoryDetailDrawerProps) {
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const [reviewMode, setReviewMode] = useState<"approve" | "reject">();
    const publishMutation = useMutation({
        mutationFn: () => publishMemory(memory.id),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: (published) => {
            void queryClient.invalidateQueries({ queryKey: ["dans", "agent", "memory-pool", poolStatus] });
            prompt.success({
                content: `记忆已发布，状态：${memoryStatusMeta(published.status).label}，下次审核：${formatDateTime(published.nextReviewAt)}。`,
            });
            onClose();
        },
    });
    const publishing = publishMutation.isPending;
    const statusMeta = memoryStatusMeta(memory.status);
    const safetyMeta = memorySafetyMeta(memory.safetyClass);
    const safetyBlocked = memory.safetyClass !== "general";
    const canApprove = memory.status === "candidate";
    const canPublish = memory.status === "approved";
    const canReject = canApprove || canPublish;
    const descriptionItems = [
        { label: "标识", value: <CopyableIdentifier mask value={memory.id} /> },
        {
            label: "层级",
            value: (
                <Tooltip content={memory.layer ?? "未知"} placement="top-left">
                    <Tag variant="light">{memory.layer ? memoryLayerLabel(memory.layer) : "—"}</Tag>
                </Tooltip>
            ),
        },
        {
            label: "类型",
            value: (
                <Tooltip content={memory.memoryType ?? "未知"} placement="top-left">
                    <Tag variant="light">{memory.memoryType ? memoryTypeLabel(memory.memoryType) : "—"}</Tag>
                </Tooltip>
            ),
        },
        {
            label: "安全等级",
            value: (
                <Tooltip content={memory.safetyClass ?? "未知"} placement="top-left">
                    <Tag theme={safetyMeta.theme} variant="light">
                        {safetyMeta.label}
                    </Tag>
                </Tooltip>
            ),
        },
        {
            label: "置信度",
            value: memory.confidence === undefined ? <EmptyValue /> : formatPercent(memory.confidence, 1),
        },
        { label: "支持次数", value: <CountValue value={memory.supportCount} /> },
        { label: "来源账号", value: <CountValue value={memory.sourceOwnerCount} /> },
        { label: "来源工作区", value: <CountValue value={memory.sourceWorkspaceCount} /> },
        { label: "审核人", value: <CopyableIdentifier mask value={memory.reviewerId} /> },
        { label: "审核时间", value: formatDateTime(memory.reviewedAt) },
        { label: "下次审核", value: formatDateTime(memory.nextReviewAt) },
        { label: "生效时间", value: formatDateTime(memory.validFrom) },
        { label: "失效时间", value: formatDateTime(memory.validTo) },
        { label: "创建时间", value: formatDateTime(memory.createdAt) },
        { label: "更新时间", value: formatDateTime(memory.updatedAt) },
    ];

    return (
        <>
            <Drawer
                attach="body"
                closeBtn={!publishing}
                closeOnEscKeydown={!publishing}
                closeOnOverlayClick={!publishing}
                destroyOnClose
                footer={false}
                header="记忆池详情"
                onClose={publishing ? undefined : onClose}
                size="min(760px, 100vw)"
                visible
            >
                <div className="flex min-w-0 flex-col gap-6">
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-col gap-1">
                            <span className="text-lg font-semibold break-words">
                                {memory.title?.trim() || "未命名记忆"}
                            </span>
                            <Tooltip content={memory.status ?? "未知"} placement="top-left">
                                <Tag theme={statusMeta.theme} variant="light">
                                    {statusMeta.label}
                                </Tag>
                            </Tooltip>
                        </div>
                        {canApprove || canPublish || canReject ? (
                            <div className="flex flex-wrap items-center gap-2">
                                {canApprove ? (
                                    <Button
                                        disabled={safetyBlocked || publishing}
                                        onClick={() => setReviewMode("approve")}
                                        size="small"
                                        theme="primary"
                                        variant="outline"
                                    >
                                        审核通过
                                    </Button>
                                ) : null}
                                {canPublish ? (
                                    <Button
                                        disabled={safetyBlocked || publishing}
                                        loading={publishing}
                                        onClick={() =>
                                            confirmGlobalDialog({
                                                confirmText: "发布",
                                                content:
                                                    "发布后该记忆会进入全局记忆池。发布前会再次校验来源账号、来源工作区和敏感信息。",
                                                onConfirm: () => publishMutation.mutate(),
                                                title: "发布记忆",
                                            })
                                        }
                                        size="small"
                                        theme="primary"
                                    >
                                        发布
                                    </Button>
                                ) : null}
                                {canReject ? (
                                    <Button
                                        disabled={publishing}
                                        onClick={() => setReviewMode("reject")}
                                        size="small"
                                        theme="danger"
                                        variant="outline"
                                    >
                                        拒绝
                                    </Button>
                                ) : null}
                            </div>
                        ) : (
                            <Tag variant="light">只读</Tag>
                        )}
                    </div>

                    <Alert
                        message="审核通过要求至少 2 个来源账号、2 个来源工作区，且安全等级为通用、不含个人敏感信息；发布时会再次校验。"
                        theme="info"
                    />
                    {safetyBlocked ? (
                        <Alert
                            message={
                                canReject
                                    ? "当前记忆的安全等级不是通用，不能审核通过或发布；仍可拒绝。"
                                    : "当前记忆的安全等级不是通用，不能审核通过或发布。"
                            }
                            theme="warning"
                        />
                    ) : null}

                    <DescriptionGrid columns={2} items={descriptionItems} />

                    <section className="flex min-w-0 flex-col gap-2">
                        <span className="text-base font-semibold">摘要</span>
                        <p className="m-0 text-sm leading-6 break-words whitespace-pre-wrap text-[var(--td-text-color-secondary)]">
                            {memory.summary?.trim() || <EmptyValue />}
                        </p>
                    </section>

                    <section className="flex min-w-0 flex-col gap-2">
                        <span className="text-base font-semibold">泛化内容</span>
                        <pre className="m-0 max-h-[320px] overflow-auto rounded-lg border border-[var(--td-component-stroke)] bg-[var(--td-bg-color-secondarycontainer)] p-3 font-sans text-sm leading-6 break-words whitespace-pre-wrap">
                            {memory.generalizedContent?.trim() || "未填写"}
                        </pre>
                    </section>
                </div>
            </Drawer>
            {reviewMode ? (
                <MemoryReviewDialog
                    id={memory.id}
                    memory={memory}
                    mode={reviewMode}
                    onClose={() => setReviewMode(undefined)}
                    onReviewed={() => {
                        setReviewMode(undefined);
                        onClose();
                    }}
                    poolStatus={poolStatus}
                />
            ) : null}
        </>
    );
}

// 来源计数缺失时显示空值，避免把未知数量误报为零。
function CountValue({ value }: { value?: number }) {
    return value === undefined ? <EmptyValue /> : formatCount(value);
}
