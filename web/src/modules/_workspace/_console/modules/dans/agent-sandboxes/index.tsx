"use client";

import { useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { AddIcon, RefreshIcon, ServerIcon } from "tdesign-icons-react";
import { Button, Tag, Tooltip } from "tdesign-react";
import type { TableProps } from "tdesign-react";

import { ConsoleTable } from "../../../components/console-table";
import { EmptyValue } from "../../../components/empty-value";
import { formatCountOrDash, formatDateTime } from "../../../composables/_format";
import { DansPage } from "../components/page";
import { type Sandbox, listMySandboxes, listSandboxes } from "../composables/_dans";
import { AGENT_MY_SANDBOXES_KEY, AGENT_SANDBOXES_KEY } from "../composables/_query-keys";
import { SandboxCreateDialog } from "./components/sandbox-create-dialog";
import { SandboxDetailDrawer } from "./components/sandbox-detail-drawer";
import { SANDBOX_POLL_STATUSES, sandboxProviderLabel, sandboxStatusMeta } from "./composables/_sandbox-display";

const FAILED_STATUSES = new Set(["failed", "expired", "cancelled"]);

type AgentSandboxesViewProps = {
    scope?: "all" | "mine";
};

// 平台范围展示全部账号，用户范围只展示本人沙箱。
export function AgentSandboxesView({ scope = "all" }: AgentSandboxesViewProps) {
    const isMine = scope === "mine";
    const [createOpen, setCreateOpen] = useState(false);
    const [selectedSandbox, setSelectedSandbox] = useState<Sandbox>();
    const sandboxesQuery = useQuery({
        queryFn: () => (isMine ? listMySandboxes(100) : listSandboxes(100)),
        queryKey: isMine ? AGENT_MY_SANDBOXES_KEY : AGENT_SANDBOXES_KEY,
        refetchInterval: (query) =>
            (query.state.data?.items ?? []).some((sandbox) => SANDBOX_POLL_STATUSES.has(sandbox.status ?? ""))
                ? 5000
                : false,
    });
    const sandboxes = sandboxesQuery.data?.items ?? [];
    const activeCount = sandboxes.filter((sandbox) => SANDBOX_POLL_STATUSES.has(sandbox.status ?? "")).length;
    const failedCount = sandboxes.filter((sandbox) => FAILED_STATUSES.has(sandbox.status ?? "")).length;
    const ownershipColumns: NonNullable<TableProps<Sandbox>["columns"]> = isMine
        ? []
        : [
              { cell: ({ row }) => row.ownerId ?? <EmptyValue />, colKey: "ownerId", title: "所属账号" },
              { cell: ({ row }) => row.workspaceId ?? <EmptyValue />, colKey: "workspaceId", title: "工作区" },
          ];
    const columns: TableProps<Sandbox>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    <Tooltip content={row.id} placement="top-left">
                        <span className="truncate font-mono text-xs">{row.id}</span>
                    </Tooltip>
                    <span className="text-xs text-[var(--td-text-color-secondary)]">
                        {sandboxProviderLabel(row.provider)} / {row.template ?? "—"}
                    </span>
                </div>
            ),
            colKey: "id",
            title: "沙箱",
        },
        ...ownershipColumns,
        {
            cell: ({ row }) => {
                const statusMeta = sandboxStatusMeta(row.status);

                return (
                    <Tag theme={statusMeta.theme} variant="light">
                        {statusMeta.label}
                    </Tag>
                );
            },
            colKey: "status",
            title: "状态",
        },
        { cell: ({ row }) => row.region ?? <EmptyValue />, colKey: "region", title: "区域" },
        { cell: ({ row }) => formatDateTime(row.startedAt), colKey: "startedAt", title: "启动时间" },
        { cell: ({ row }) => formatDateTime(row.expiresAt), colKey: "expiresAt", title: "过期时间" },
        {
            cell: ({ row }) =>
                row.errorCode ? (
                    <div className="flex max-w-[240px] flex-col gap-1 text-xs">
                        <span className="font-mono">{row.errorCode}</span>
                        <span className="truncate text-[var(--td-text-color-secondary)]" title={row.errorMessage}>
                            {row.errorMessage ?? "—"}
                        </span>
                    </div>
                ) : (
                    <EmptyValue />
                ),
            colKey: "errorCode",
            title: "异常",
        },
        {
            align: "right",
            cell: ({ row }) => (
                <Button onClick={() => setSelectedSandbox(row)} size="small" variant="text">
                    查看
                </Button>
            ),
            colKey: "detail",
            title: "操作",
            width: 90,
        },
    ];

    return (
        <>
            <DansPage
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        {isMine ? null : (
                            <Button icon={<AddIcon />} onClick={() => setCreateOpen(true)} theme="primary">
                                新建沙箱
                            </Button>
                        )}
                        <Button
                            icon={<RefreshIcon />}
                            loading={sandboxesQuery.isFetching}
                            onClick={() => void sandboxesQuery.refetch()}
                            variant="outline"
                        >
                            刷新
                        </Button>
                    </div>
                }
                breadcrumbParents={isMine ? ["Agent"] : undefined}
                description={
                    isMine
                        ? "仅展示本人沙箱实例的真实运行状态、资源模板和过期信息。"
                        : "沙箱实例按 Agent 会话隔离，平台范围展示真实运行状态、资源模板和过期信息。"
                }
                icon={<ServerIcon size={22} />}
                metrics={[
                    { label: "沙箱总数", value: formatCountOrDash(sandboxesQuery.data?.items?.length) },
                    { label: "运行中", value: formatCountOrDash(activeCount) },
                    { label: "失败或过期", value: formatCountOrDash(failedCount) },
                ]}
                section="Agent"
                title={isMine ? "我的沙箱" : "沙箱"}
                scopeNote={
                    isMine
                        ? undefined
                        : "平台列表可查看全部账号的沙箱元数据；详情、命令执行、停止、恢复和销毁仅允许沙箱所属账号在当前工作区操作。"
                }
            >
                <ConsoleTable
                    columns={columns}
                    data={sandboxes}
                    error={sandboxesQuery.error}
                    loading={sandboxesQuery.isPending}
                    onRetry={() => void sandboxesQuery.refetch()}
                    rowKey="id"
                    title="沙箱实例"
                />
            </DansPage>
            {isMine ? null : (
                <SandboxCreateDialog
                    onClose={() => setCreateOpen(false)}
                    onCreated={(sandbox) => setSelectedSandbox(sandbox)}
                    open={createOpen}
                    scope={scope}
                />
            )}
            {selectedSandbox ? (
                <SandboxDetailDrawer onClose={() => setSelectedSandbox(undefined)} sandbox={selectedSandbox} />
            ) : null}
        </>
    );
}
