"use client";

import { useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { RefreshIcon, VideoIcon } from "tdesign-icons-react";
import { Button, Tag, Tooltip } from "tdesign-react";
import type { TableProps } from "tdesign-react";

import { ConsoleTable } from "../../../components/console-table";
import { EmptyValue } from "../../../components/empty-value";
import { formatCountOrDash, formatDateTime } from "../../../composables/_format";
import { DansPage } from "../components/page";
import { type GenerationTask, listGenerationTasks, listMyGenerationTasks } from "../composables/_dans";
import { DANS_CREATION_TASKS_KEY, DANS_MY_CREATION_TASKS_KEY } from "../composables/_query-keys";
import { TaskDetailDrawer } from "./components/task-detail-drawer";
import {
    generationTaskErrorLabel,
    generationTaskStatusLabel,
    generationTaskStatusTheme,
    isActiveGenerationTaskStatus,
} from "./composables/_task-status";

const FAILED_STATUSES = new Set(["failed", "cancelled"]);

const SUCCEEDED_STATUSES = new Set(["succeeded"]);

type CreationTasksViewProps = {
    scope?: "all" | "mine";
};

// 按范围提供生成任务概览和详情排查入口。
export function CreationTasksView({ scope = "all" }: CreationTasksViewProps) {
    const isMine = scope === "mine";
    const [selectedTask, setSelectedTask] = useState<GenerationTask>();
    const tasksQuery = useQuery({
        queryFn: () => (isMine ? listMyGenerationTasks(100) : listGenerationTasks(100)),
        queryKey: isMine ? DANS_MY_CREATION_TASKS_KEY : DANS_CREATION_TASKS_KEY,
        // 活跃任务高频刷新，全部终态后降低轮询频率。
        refetchInterval: (query) =>
            (query.state.data?.items ?? []).some((task) => isActiveGenerationTaskStatus(task.status)) ? 3000 : 15000,
    });
    const tasks = tasksQuery.data?.items ?? [];
    const runningCount = tasks.filter((task) => isActiveGenerationTaskStatus(task.status)).length;
    const failedCount = tasks.filter((task) => FAILED_STATUSES.has(task.status ?? "")).length;
    const succeededCount = tasks.filter((task) => SUCCEEDED_STATUSES.has(task.status ?? "")).length;
    const columns: TableProps<GenerationTask>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="line-clamp-2 max-w-[360px]">{row.prompt ?? <EmptyValue />}</span>
                    <Tooltip content={row.id} placement="top-left">
                        <span className="truncate font-mono text-xs text-[var(--td-text-color-secondary)]">
                            {row.id}
                        </span>
                    </Tooltip>
                </div>
            ),
            colKey: "prompt",
            title: "任务",
        },
        {
            cell: ({ row }) => {
                const ownerName = row.ownerName?.trim();
                const ownerLabel = ownerName || row.ownerId;
                return (
                    <div className="flex min-w-0 flex-col gap-1">
                        <span className="line-clamp-2 max-w-[180px]">{ownerLabel || <EmptyValue />}</span>
                        {ownerName && row.ownerId ? (
                            <Tooltip content={row.ownerId} placement="top-left">
                                <span className="truncate font-mono text-xs text-[var(--td-text-color-secondary)]">
                                    {row.ownerId}
                                </span>
                            </Tooltip>
                        ) : null}
                    </div>
                );
            },
            colKey: "ownerName",
            title: "用户",
        },
        {
            cell: ({ row }) => (
                <div className="flex flex-wrap gap-1">
                    <Tag variant="light">{row.mediaType ?? "—"}</Tag>
                    <Tag variant="light">{row.operation ?? "—"}</Tag>
                </div>
            ),
            colKey: "mediaType",
            title: "媒体 / 操作",
        },
        {
            cell: ({ row }) => {
                const modelName = row.modelName?.trim();
                const modelLabel = modelName || row.modelId;
                return (
                    <div className="flex min-w-0 flex-col gap-1">
                        <span className="line-clamp-2 max-w-[220px]">{modelLabel || <EmptyValue />}</span>
                        {modelName && row.modelId ? (
                            <Tooltip content={row.modelId} placement="top-left">
                                <span className="truncate font-mono text-xs text-[var(--td-text-color-secondary)]">
                                    {row.modelId}
                                </span>
                            </Tooltip>
                        ) : null}
                    </div>
                );
            },
            colKey: "modelName",
            title: "模型",
        },
        {
            cell: ({ row }) => (
                <Tag theme={generationTaskStatusTheme(row.status)} variant="light">
                    {generationTaskStatusLabel(row.status)}
                </Tag>
            ),
            colKey: "status",
            title: "状态",
        },
        { cell: ({ row }) => `${row.resultAssetIds?.length ?? 0} 个`, colKey: "resultAssetIds", title: "结果资产" },
        { cell: ({ row }) => formatDateTime(row.startedAt), colKey: "startedAt", title: "开始时间" },
        { cell: ({ row }) => formatDateTime(row.finishedAt), colKey: "finishedAt", title: "结束时间" },
        {
            cell: ({ row }) =>
                row.errorCode ? (
                    <Tooltip
                        content={row.errorMessage ? `${row.errorMessage}（${row.errorCode}）` : row.errorCode}
                        placement="top-left"
                    >
                        <span className="max-w-[180px] truncate text-xs">
                            {generationTaskErrorLabel(row.errorCode)}
                        </span>
                    </Tooltip>
                ) : (
                    <EmptyValue />
                ),
            colKey: "errorCode",
            title: "异常",
        },
        {
            align: "right",
            cell: ({ row }) => (
                <Button
                    onClick={(event) => {
                        event.stopPropagation();
                        setSelectedTask(row);
                    }}
                    size="small"
                    variant="text"
                >
                    详情
                </Button>
            ),
            colKey: "detail",
            title: "操作",
            width: 88,
        },
    ];

    return (
        <>
            <DansPage
                actions={
                    <Button
                        icon={<RefreshIcon />}
                        loading={tasksQuery.isFetching}
                        onClick={() => void tasksQuery.refetch()}
                        variant="outline"
                    >
                        刷新
                    </Button>
                }
                breadcrumbParents={isMine ? ["创作"] : undefined}
                description={
                    isMine
                        ? "仅展示本人发起的生成任务，包含用户、媒体类型、操作、模型、执行状态、错误和结果资产数量，存在活跃任务时每 3 秒自动刷新。"
                        : "生成任务展示平台范围的用户、媒体类型、操作、模型、执行状态、错误和结果资产数量，存在活跃任务时每 3 秒自动刷新。"
                }
                icon={<VideoIcon size={22} />}
                metrics={[
                    { label: "当前页任务", value: formatCountOrDash(tasksQuery.data?.items?.length) },
                    { label: "处理中", value: formatCountOrDash(runningCount) },
                    { label: "成功", value: formatCountOrDash(succeededCount) },
                    { label: "失败或取消", value: formatCountOrDash(failedCount) },
                ]}
                section="创作"
                title={isMine ? "我的生成任务" : "生成任务"}
            >
                <ConsoleTable
                    columns={columns}
                    data={tasks}
                    error={tasksQuery.error}
                    loading={tasksQuery.isPending}
                    onRetry={() => void tasksQuery.refetch()}
                    rowKey="id"
                    tableProps={{ onRowClick: ({ row }) => setSelectedTask(row) }}
                    title="任务列表"
                />
            </DansPage>
            {selectedTask ? (
                <TaskDetailDrawer
                    key={selectedTask.id}
                    onClose={() => setSelectedTask(undefined)}
                    task={selectedTask}
                />
            ) : null}
        </>
    );
}
