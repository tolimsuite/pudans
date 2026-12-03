"use client";

import { useState } from "react";

import { useParams } from "next/navigation";

import { useQuery } from "@tanstack/react-query";
import { RefreshIcon, TerminalIcon } from "tdesign-icons-react";
import { Alert, Button, Drawer, Empty, Skeleton, Tag, Tooltip } from "tdesign-react";
import type { TableProps } from "tdesign-react";

import { ConsoleTable } from "../../../components/console-table";
import { CopyableIdentifier } from "../../../components/copyable-identifier";
import { DescriptionGrid } from "../../../components/description-grid";
import { EmptyValue } from "../../../components/empty-value";
import { consoleErrorMessage } from "../../../composables/_errors";
import { formatCountOrDash, formatDateTime, formatPath } from "../../../composables/_format";
import { useConsoleSession } from "../../../composables/_session";
import { DansPage } from "../components/page";
import {
    type AgentMessage,
    type AgentSession,
    getAgentSessionSummary,
    getMyAgentSessionSummary,
    listAgentMessages,
    listAgentSessions,
    listMyAgentSessions,
} from "../composables/_dans";
import {
    DANS_AGENT_SESSIONS_KEY,
    DANS_AGENT_SESSION_SUMMARY_KEY,
    DANS_MY_AGENT_SESSIONS_KEY,
    DANS_MY_AGENT_SESSION_SUMMARY_KEY,
} from "../composables/_query-keys";

const ROLE_LABELS: Record<string, string> = {
    assistant: "助手",
    system: "系统",
    tool: "工具",
    user: "用户",
};

const SESSION_STATUSES: Record<string, { label: string; theme: "default" | "success" }> = {
    active: { label: "活跃", theme: "success" },
    archived: { label: "已归档", theme: "default" },
};

// 未知状态保留原值，避免新增状态被误显示为活跃。
function sessionStatusMeta(status?: string): { label: string; theme: "default" | "success" } {
    return SESSION_STATUSES[status ?? ""] ?? { label: status || "未知", theme: "default" };
}

type AgentSessionsViewProps = {
    scope?: "all" | "mine";
};

// 平台范围展示全部账号，用户范围只展示本人会话。
export function AgentSessionsView({ scope = "all" }: AgentSessionsViewProps) {
    const isMine = scope === "mine";
    const [selectedSession, setSelectedSession] = useState<AgentSession>();
    const sessionsQuery = useQuery({
        queryFn: () => (isMine ? listMyAgentSessions(100) : listAgentSessions(100)),
        queryKey: isMine ? DANS_MY_AGENT_SESSIONS_KEY : DANS_AGENT_SESSIONS_KEY,
        refetchInterval: 15000,
    });
    const summaryQuery = useQuery({
        queryFn: isMine ? getMyAgentSessionSummary : getAgentSessionSummary,
        queryKey: isMine ? DANS_MY_AGENT_SESSION_SUMMARY_KEY : DANS_AGENT_SESSION_SUMMARY_KEY,
        refetchInterval: 10000,
    });
    const sessions = sessionsQuery.data?.items ?? [];
    const ownershipColumns: NonNullable<TableProps<AgentSession>["columns"]> = isMine
        ? []
        : [
              { cell: ({ row }) => row.ownerId ?? <EmptyValue />, colKey: "ownerId", title: "所属账号" },
              { cell: ({ row }) => row.workspaceId ?? <EmptyValue />, colKey: "workspaceId", title: "工作区" },
          ];
    const columns: TableProps<AgentSession>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="truncate font-medium">{row.title ?? "未命名会话"}</span>
                    <Tooltip content={row.id} placement="top-left">
                        <span className="truncate font-mono text-xs text-[var(--td-text-color-secondary)]">
                            {row.id}
                        </span>
                    </Tooltip>
                </div>
            ),
            colKey: "title",
            title: "会话",
        },
        ...ownershipColumns,
        {
            cell: ({ row }) => {
                const statusMeta = sessionStatusMeta(row.status);

                return (
                    <Tag theme={statusMeta.theme} variant="light">
                        {statusMeta.label}
                    </Tag>
                );
            },
            colKey: "status",
            title: "状态",
        },
        { cell: ({ row }) => formatDateTime(row.lastMessageAt), colKey: "lastMessageAt", title: "最后消息" },
        { cell: ({ row }) => formatDateTime(row.createdAt), colKey: "createdAt", title: "创建时间" },
        { cell: ({ row }) => formatDateTime(row.updatedAt), colKey: "updatedAt", title: "更新时间" },
        {
            align: "right",
            cell: ({ row }) => (
                <Button onClick={() => setSelectedSession(row)} size="small" variant="text">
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
                    <Button
                        icon={<RefreshIcon />}
                        loading={sessionsQuery.isFetching || summaryQuery.isFetching}
                        onClick={() => {
                            void sessionsQuery.refetch();
                            void summaryQuery.refetch();
                        }}
                        variant="outline"
                    >
                        刷新
                    </Button>
                }
                breadcrumbParents={isMine ? ["Agent"] : undefined}
                description={
                    isMine
                        ? "仅展示本人会话的消息入口、运行状态和最近活动，Token 汇总来自真实助手消息用量，每 10 秒自动刷新。"
                        : "平台会话数据用于查看全部账号的消息入口、运行状态和最近活动，Token 汇总来自真实助手消息用量，每 10 秒自动刷新。"
                }
                icon={<TerminalIcon size={22} />}
                metrics={[
                    { label: "会话总数", value: formatCountOrDash(summaryQuery.data?.total) },
                    { label: "活跃会话", value: formatCountOrDash(summaryQuery.data?.active) },
                    { label: "Token 总量", value: formatCountOrDash(summaryQuery.data?.totalTokens) },
                    { label: "最后消息", value: formatDateTime(summaryQuery.data?.latestMessageAt) },
                ]}
                section="Agent"
                scopeNote={
                    isMine
                        ? undefined
                        : "权限说明：平台列表可查看全部账号的会话元数据；消息内容接口仅允许会话所属账号在当前工作区读取。"
                }
                title={isMine ? "我的会话" : "会话与运行"}
            >
                <ConsoleTable
                    columns={columns}
                    data={sessions}
                    error={sessionsQuery.error}
                    loading={sessionsQuery.isPending}
                    onRetry={() => void sessionsQuery.refetch()}
                    rowKey="id"
                    title="会话列表"
                />
            </DansPage>
            {selectedSession ? (
                <SessionDetailDrawer
                    onClose={() => setSelectedSession(undefined)}
                    scope={scope}
                    session={selectedSession}
                />
            ) : null}
        </>
    );
}

type SessionDetailDrawerProps = {
    onClose: () => void;
    scope?: "all" | "mine";
    session: AgentSession;
};

// 平台范围校验账号和工作区，用户范围直接读取本人消息并由后端校验归属。
function SessionDetailDrawer({ onClose, scope = "all", session }: SessionDetailDrawerProps) {
    const sessionQuery = useConsoleSession();
    const { workspace } = useParams<{ workspace: string }>();
    const isMine = scope === "mine";
    const username = sessionQuery.data?.username;
    const activeWorkspace = workspace ? formatPath(workspace) : undefined;
    const canReadMessages =
        isMine ||
        Boolean(
            username &&
            activeWorkspace &&
            session.ownerId &&
            session.workspaceId &&
            session.ownerId === username &&
            session.workspaceId === activeWorkspace,
        );
    const checkingAccess = !isMine && sessionQuery.isPending;
    const accessCheckFailed = !isMine && sessionQuery.isError;
    const messagesQuery = useQuery({
        enabled: canReadMessages,
        queryFn: () => listAgentMessages(session.id),
        queryKey: ["dans", "agent", "session-messages", session.id],
    });
    const messages = messagesQuery.data?.items ?? [];
    const statusMeta = sessionStatusMeta(session.status);
    const descriptionItems = [
        { label: "会话标题", value: session.title ?? <EmptyValue /> },
        {
            label: "状态",
            value: (
                <Tag theme={statusMeta.theme} variant="light">
                    {statusMeta.label}
                </Tag>
            ),
        },
        { label: "Profile", value: session.profile ?? <EmptyValue /> },
        { label: "默认模型", value: session.defaultModelId ?? <EmptyValue /> },
        { label: "所属账号", value: session.ownerId ?? <EmptyValue /> },
        { label: "工作区", value: session.workspaceId ?? <EmptyValue /> },
        { label: "创建时间", value: formatDateTime(session.createdAt) },
        { label: "更新时间", value: formatDateTime(session.updatedAt) },
        { label: "最后消息", value: formatDateTime(session.lastMessageAt) },
        {
            label: "会话标识",
            value: <CopyableIdentifier mask value={session.id} />,
        },
    ];

    return (
        <Drawer
            attach="body"
            closeBtn
            destroyOnClose
            footer={false}
            header="会话详情"
            onClose={onClose}
            size="min(720px, 100vw)"
            visible
        >
            <div className="flex min-w-0 flex-col gap-5">
                <DescriptionGrid columns={2} items={descriptionItems} />
                <div className="flex items-center justify-between gap-3">
                    <div className="flex flex-col gap-1">
                        <span className="text-base font-semibold">会话消息</span>
                        <span className="text-xs text-[var(--td-text-color-secondary)]">
                            按接口返回顺序展示，最新消息在前。
                        </span>
                    </div>
                    {canReadMessages && messagesQuery.data ? <Tag variant="light">共 {messages.length} 条</Tag> : null}
                </div>
                {checkingAccess ? <Alert message="正在确认当前账号与工作区。" theme="info" /> : null}
                {accessCheckFailed ? (
                    <Alert message={`无法确认当前账号：${consoleErrorMessage(sessionQuery.error)}`} theme="error" />
                ) : null}
                {!checkingAccess && !accessCheckFailed && !canReadMessages ? (
                    <Alert message="该会话不属于当前账号和当前工作区，消息接口仅允许本人读取。" theme="warning" />
                ) : null}
                {canReadMessages && messagesQuery.error ? (
                    <Alert message={consoleErrorMessage(messagesQuery.error)} theme="error" />
                ) : null}
                {canReadMessages && messagesQuery.isPending ? (
                    <Skeleton animation="gradient" theme="paragraph" />
                ) : null}
                {canReadMessages && messagesQuery.isSuccess && messages.length === 0 ? (
                    <Empty description="暂无消息" />
                ) : null}
                {canReadMessages && messages.length > 0 ? (
                    <div className="flex flex-col gap-3">
                        {messages.map((message) => (
                            <MessageCard key={message.id} message={message} />
                        ))}
                    </div>
                ) : null}
            </div>
        </Drawer>
    );
}

// 消息正文按纯文本展示，保留换行且不解析富文本。
function MessageCard({ message }: { message: AgentMessage }) {
    const role = message.role ?? "";
    const roleTheme = role === "user" ? "primary" : role === "assistant" ? "success" : "default";

    return (
        <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-[var(--td-component-stroke)] p-3">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Tag theme={roleTheme} variant="light">
                        {ROLE_LABELS[role] ?? (role || "未知角色")}
                    </Tag>
                    <span className="text-xs text-[var(--td-text-color-secondary)]">
                        {formatDateTime(message.createdAt)}
                    </span>
                </div>
                <span className="font-mono text-xs text-[var(--td-text-color-placeholder)]">{message.id}</span>
            </div>
            <pre className="m-0 max-h-[320px] overflow-auto font-sans text-sm leading-6 break-words whitespace-pre-wrap">
                {messageText(message)}
            </pre>
            <div className="flex flex-wrap items-center gap-2 text-xs">
                {message.runId ? (
                    <Tooltip content={message.runId} placement="top-left">
                        <span className="max-w-[320px] truncate font-mono">运行 {message.runId}</span>
                    </Tooltip>
                ) : null}
                {(message.assetIds ?? []).map((assetId) => (
                    <Tag key={assetId} size="small" variant="outline">
                        {assetId}
                    </Tag>
                ))}
            </div>
        </div>
    );
}

// 非字符串内容转成格式化 JSON，避免直接把对象渲染成占位文本。
function messageText(message: AgentMessage): string {
    const text = message.content?.text;

    if (typeof text === "string") {
        return text;
    }

    if (text === undefined || text === null) {
        return "无文本内容";
    }

    return JSON.stringify(text, null, 2) ?? String(text);
}
