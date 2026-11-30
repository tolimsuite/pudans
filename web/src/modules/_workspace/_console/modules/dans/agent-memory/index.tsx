"use client";

import { useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { HistoryIcon, RefreshIcon } from "tdesign-icons-react";
import { Button, Select, Tabs, Tag, Tooltip } from "tdesign-react";
import type { TableProps } from "tdesign-react";

import { ConsoleTable } from "../../../components/console-table";
import { EmptyValue } from "../../../components/empty-value";
import { formatCountOrDash, formatDateTime } from "../../../composables/_format";
import { DansPage } from "../components/page";
import {
    type MemoryJob,
    type MemoryPoolItem,
    type MemoryVectorSpace,
    listMemoryJobs,
    listMemoryPool,
    listMemoryVectorSpaces,
} from "../composables/_dans";
import { MemoryDetailDrawer } from "./components/memory-detail-drawer";
import {
    MEMORY_POOL_STATUS_OPTIONS,
    memoryJobStatusMeta,
    memoryJobTypeLabel,
    memoryLayerLabel,
    memoryMetricLabel,
    memorySafetyMeta,
    memoryScopeLabel,
    memoryStatusMeta,
    memoryStorageTypeLabel,
    memoryTypeLabel,
    memoryVectorStatusMeta,
} from "./composables/_memory-display";

const TABS = [
    { label: "记忆池", value: "pool" },
    { label: "提取任务", value: "jobs" },
    { label: "向量空间", value: "vectors" },
] as const;

type MemoryTab = (typeof TABS)[number]["value"];

// 记忆与理解统一展示记忆池、提取任务和向量空间。
export function AgentMemoryView() {
    const [tab, setTab] = useState<MemoryTab>("pool");
    const [poolStatus, setPoolStatus] = useState("published");
    const [selectedMemory, setSelectedMemory] = useState<MemoryPoolItem>();
    const poolQuery = useQuery({
        queryFn: () => listMemoryPool(poolStatus, 100),
        queryKey: ["dans", "agent", "memory-pool", poolStatus],
    });
    const jobsQuery = useQuery({
        queryFn: () => listMemoryJobs(100),
        queryKey: ["dans", "agent", "memory-jobs"],
    });
    const vectorsQuery = useQuery({
        queryFn: listMemoryVectorSpaces,
        queryKey: ["dans", "agent", "memory-vector-spaces"],
    });
    const pool = poolQuery.data ?? [];
    const jobs = jobsQuery.data ?? [];
    const vectors = vectorsQuery.data ?? [];
    const activeQuery = tab === "pool" ? poolQuery : tab === "jobs" ? jobsQuery : vectorsQuery;
    const refresh = () => {
        void poolQuery.refetch();
        void jobsQuery.refetch();
        void vectorsQuery.refetch();
    };
    const poolColumns: TableProps<MemoryPoolItem>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="font-medium">{row.title ?? <EmptyValue />}</span>
                    <span className="line-clamp-2 max-w-[360px] text-xs text-[var(--td-text-color-secondary)]">
                        {row.summary ?? row.generalizedContent ?? "—"}
                    </span>
                </div>
            ),
            colKey: "title",
            title: "记忆",
        },
        {
            cell: ({ row }) => (
                <div className="flex flex-wrap gap-1">
                    <Tooltip content={row.layer ?? "未知"} placement="top-left">
                        <Tag variant="light">{row.layer ? memoryLayerLabel(row.layer) : "—"}</Tag>
                    </Tooltip>
                    <Tooltip content={row.memoryType ?? "未知"} placement="top-left">
                        <Tag variant="light">{row.memoryType ? memoryTypeLabel(row.memoryType) : "—"}</Tag>
                    </Tooltip>
                </div>
            ),
            colKey: "layer",
            title: "层级 / 类型",
        },
        {
            cell: ({ row }) => `${row.sourceOwnerCount ?? 0} / ${row.sourceWorkspaceCount ?? 0}`,
            colKey: "sourceOwnerCount",
            title: "来源账号 / 工作区",
        },
        {
            cell: ({ row }) => {
                const safetyMeta = memorySafetyMeta(row.safetyClass);

                return (
                    <Tooltip content={row.safetyClass ?? "未知"} placement="top-left">
                        <Tag theme={safetyMeta.theme} variant="light">
                            {safetyMeta.label}
                        </Tag>
                    </Tooltip>
                );
            },
            colKey: "safetyClass",
            title: "安全等级",
        },
        {
            cell: ({ row }) => {
                const statusMeta = memoryStatusMeta(row.status);

                return (
                    <Tooltip content={row.status ?? "未知"} placement="top-left">
                        <Tag theme={statusMeta.theme} variant="light">
                            {statusMeta.label}
                        </Tag>
                    </Tooltip>
                );
            },
            colKey: "status",
            title: "状态",
        },
        { cell: ({ row }) => formatDateTime(row.reviewedAt), colKey: "reviewedAt", title: "审核时间" },
        { cell: ({ row }) => formatDateTime(row.updatedAt), colKey: "updatedAt", title: "更新时间" },
        {
            align: "right",
            cell: ({ row }) => (
                <Button
                    onClick={(event) => {
                        event.stopPropagation();
                        setSelectedMemory(row);
                    }}
                    size="small"
                    variant="text"
                >
                    查看
                </Button>
            ),
            colKey: "detail",
            title: "操作",
            width: 88,
        },
    ];
    const jobColumns: TableProps<MemoryJob>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    {row.jobType ? (
                        <Tooltip content={row.jobType} placement="top-left">
                            <span className="font-medium">{memoryJobTypeLabel(row.jobType)}</span>
                        </Tooltip>
                    ) : (
                        <EmptyValue />
                    )}
                    {row.scopeType ? (
                        <Tooltip content={row.scopeType} placement="top-left">
                            <span className="truncate text-xs text-[var(--td-text-color-secondary)]">
                                {memoryScopeLabel(row.scopeType)}
                            </span>
                        </Tooltip>
                    ) : (
                        <span className="text-xs text-[var(--td-text-color-secondary)]">—</span>
                    )}
                </div>
            ),
            colKey: "jobType",
            title: "任务",
        },
        {
            cell: ({ row }) => `${row.processedItems ?? 0} / ${row.totalItems ?? 0}`,
            colKey: "processedItems",
            title: "已处理 / 总数",
        },
        {
            cell: ({ row }) => {
                const statusMeta = memoryJobStatusMeta(row.status);

                return (
                    <Tooltip content={row.status ?? "未知"} placement="top-left">
                        <Tag theme={statusMeta.theme} variant="light">
                            {statusMeta.label}
                        </Tag>
                    </Tooltip>
                );
            },
            colKey: "status",
            title: "状态",
        },
        { cell: ({ row }) => formatDateTime(row.createdAt), colKey: "createdAt", title: "创建时间" },
        { cell: ({ row }) => row.errorCode ?? <EmptyValue />, colKey: "errorCode", title: "错误码" },
    ];
    const vectorColumns: TableProps<MemoryVectorSpace>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="truncate font-mono text-xs">{row.tableName ?? row.id}</span>
                    <span className="text-xs text-[var(--td-text-color-secondary)]">{row.modelKey ?? "—"}</span>
                </div>
            ),
            colKey: "tableName",
            title: "向量空间",
        },
        {
            cell: ({ row }) => `${row.dimension ?? "—"} / ${row.metric ? memoryMetricLabel(row.metric) : "—"}`,
            colKey: "dimension",
            title: "维度 / 度量",
        },
        {
            cell: ({ row }) =>
                row.storageType ? (
                    <Tooltip content={row.storageType} placement="top-left">
                        <span>{memoryStorageTypeLabel(row.storageType)}</span>
                    </Tooltip>
                ) : (
                    <EmptyValue />
                ),
            colKey: "storageType",
            title: "存储类型",
        },
        {
            cell: ({ row }) => {
                const statusMeta = memoryVectorStatusMeta(row.status);

                return (
                    <Tooltip content={row.status ?? "未知"} placement="top-left">
                        <Tag theme={statusMeta.theme} variant="light">
                            {statusMeta.label}
                        </Tag>
                    </Tooltip>
                );
            },
            colKey: "status",
            title: "状态",
        },
        { cell: ({ row }) => formatDateTime(row.updatedAt), colKey: "updatedAt", title: "更新时间" },
    ];

    return (
        <DansPage
            actions={
                <div className="flex flex-wrap items-center gap-2">
                    {tab === "pool" ? (
                        <Select
                            className="w-[160px]"
                            onChange={(value) => setPoolStatus(String(value))}
                            options={MEMORY_POOL_STATUS_OPTIONS.map((item) => ({ ...item }))}
                            value={poolStatus}
                        />
                    ) : null}
                    <Button icon={<RefreshIcon />} loading={activeQuery.isFetching} onClick={refresh} variant="outline">
                        刷新
                    </Button>
                </div>
            }
            description="记忆池和提取任务使用平台管理范围；向量空间用于观察真实索引状态。"
            icon={<HistoryIcon size={22} />}
            metrics={[
                { label: "当前状态记忆", value: formatCountOrDash(poolQuery.data?.length) },
                { label: "提取任务", value: formatCountOrDash(jobsQuery.data?.length) },
                { label: "向量空间", value: formatCountOrDash(vectorsQuery.data?.length) },
            ]}
            section="Agent"
            title="记忆与理解"
        >
            <Tabs
                list={TABS.map((item) => ({ label: item.label, value: item.value }))}
                onChange={(value) => setTab(String(value) as MemoryTab)}
                value={tab}
            />
            {tab === "pool" ? (
                <ConsoleTable
                    columns={poolColumns}
                    data={pool}
                    error={poolQuery.error}
                    loading={poolQuery.isPending}
                    onRetry={() => void poolQuery.refetch()}
                    rowKey="id"
                    title="记忆池"
                />
            ) : tab === "jobs" ? (
                <ConsoleTable
                    columns={jobColumns}
                    data={jobs}
                    error={jobsQuery.error}
                    loading={jobsQuery.isPending}
                    onRetry={() => void jobsQuery.refetch()}
                    rowKey="id"
                    title="提取任务"
                />
            ) : (
                <ConsoleTable
                    columns={vectorColumns}
                    data={vectors}
                    error={vectorsQuery.error}
                    loading={vectorsQuery.isPending}
                    onRetry={() => void vectorsQuery.refetch()}
                    rowKey="id"
                    title="向量空间"
                />
            )}
            {selectedMemory ? (
                <MemoryDetailDrawer
                    key={selectedMemory.id}
                    memory={selectedMemory}
                    onClose={() => setSelectedMemory(undefined)}
                    poolStatus={poolStatus}
                />
            ) : null}
        </DansPage>
    );
}
