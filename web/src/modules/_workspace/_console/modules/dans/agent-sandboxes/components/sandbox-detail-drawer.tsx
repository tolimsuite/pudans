"use client";

import { useParams } from "next/navigation";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Drawer, Form, Input, InputNumber, Skeleton, Tag, Textarea, Tooltip } from "tdesign-react";
import type { TableProps } from "tdesign-react";

import { confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";

import { ConsoleTable } from "../../../../components/console-table";
import { CopyableIdentifier } from "../../../../components/copyable-identifier";
import { DescriptionGrid } from "../../../../components/description-grid";
import { EmptyValue } from "../../../../components/empty-value";
import { consoleErrorMessage } from "../../../../composables/_errors";
import { formatDateTime, formatPath } from "../../../../composables/_format";
import { useConsoleSession } from "../../../../composables/_session";
import {
    type Sandbox,
    type SandboxExecInput,
    type SandboxExecResult,
    type SandboxOperation,
    deleteSandbox,
    execSandbox,
    getSandbox,
    listSandboxOperations,
    resumeSandbox,
    stopSandbox,
} from "../../composables/_dans";
import { AGENT_SANDBOXES_KEY } from "../../composables/_query-keys";
import {
    SANDBOX_POLL_STATUSES,
    sandboxCanDestroy,
    sandboxCanExec,
    sandboxCanResume,
    sandboxCanStop,
    sandboxOperationStatusMeta,
    sandboxOperationTypeLabel,
    sandboxProviderLabel,
    sandboxStatusMeta,
} from "../composables/_sandbox-display";

const COMMAND_MAX_BYTES = 16 * 1024;
const DEFAULT_TIMEOUT_SECONDS = 120;
const MIN_TIMEOUT_SECONDS = 1;
const MAX_TIMEOUT_SECONDS = 300;

type SandboxExecFormValues = {
    command: string;
    timeoutSeconds?: number;
    workdir?: string;
};

type SandboxDetailDrawerProps = {
    onClose: () => void;
    sandbox: Sandbox;
};

// 详情与操作接口只允许沙箱所属账号和当前工作区访问，管理员列表不能下钻他人沙箱。
export function SandboxDetailDrawer({ onClose, sandbox }: SandboxDetailDrawerProps) {
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const [execForm] = Form.useForm();
    const sessionQuery = useConsoleSession();
    const { workspace } = useParams<{ workspace: string }>();
    const username = sessionQuery.data?.username;
    const activeWorkspace = workspace ? formatPath(workspace) : undefined;
    const canAccess = Boolean(
        username &&
        activeWorkspace &&
        sandbox.ownerId &&
        sandbox.workspaceId &&
        sandbox.ownerId === username &&
        sandbox.workspaceId === activeWorkspace,
    );
    const checkingAccess = sessionQuery.isPending;
    const accessCheckFailed = sessionQuery.isError;
    const detailQueryKey = ["dans", "agent", "sandbox", sandbox.id] as const;
    const detailQuery = useQuery({
        enabled: canAccess,
        placeholderData: sandbox,
        queryFn: () => getSandbox(sandbox.id),
        queryKey: detailQueryKey,
        refetchInterval: (query) => {
            const status = query.state.data?.status ?? sandbox.status;

            return SANDBOX_POLL_STATUSES.has(status ?? "") ? 5000 : false;
        },
    });
    const operationsQuery = useQuery({
        enabled: canAccess,
        queryFn: () => listSandboxOperations(sandbox.id, 100),
        queryKey: ["dans", "agent", "sandbox", sandbox.id, "operations"],
    });
    const detail = detailQuery.data ?? sandbox;
    const statusMeta = sandboxStatusMeta(detail.status);
    const canExec = canAccess && sandboxCanExec(detail.status);
    const invalidateSandboxList = () => void queryClient.invalidateQueries({ queryKey: AGENT_SANDBOXES_KEY });
    const invalidateOperations = () =>
        void queryClient.invalidateQueries({
            queryKey: ["dans", "agent", "sandbox", sandbox.id, "operations"],
        });
    // 停止或恢复后同步详情缓存，同时刷新列表和操作记录。
    const syncSandbox = (updated: Sandbox) => {
        queryClient.setQueryData(detailQueryKey, updated);
        invalidateSandboxList();
        invalidateOperations();
    };
    const stopMutation = useMutation({
        mutationFn: () => stopSandbox(sandbox.id),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: (updated) => {
            syncSandbox(updated);
            prompt.success({ content: "沙箱已停止，可在停止状态恢复。" });
        },
    });
    const resumeMutation = useMutation({
        mutationFn: () => resumeSandbox(sandbox.id),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: (updated) => {
            syncSandbox(updated);
            prompt.success({ content: "沙箱恢复已提交。" });
        },
    });
    const deleteMutation = useMutation({
        mutationFn: () => deleteSandbox(sandbox.id),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: () => {
            invalidateSandboxList();
            prompt.success({ content: "沙箱已销毁。" });
            onClose();
        },
    });
    const execMutation = useMutation({
        mutationFn: async (values: SandboxExecFormValues) => {
            const input: SandboxExecInput = {
                command: values.command.trim(),
                riskLevel: "low",
                timeoutSeconds: values.timeoutSeconds,
            };

            if (values.workdir?.trim()) {
                input.workdir = values.workdir.trim();
            }

            return execSandbox(sandbox.id, input);
        },
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: () => {
            invalidateOperations();
        },
    });
    const busy =
        stopMutation.isPending || resumeMutation.isPending || deleteMutation.isPending || execMutation.isPending;
    const descriptionItems = [
        { label: "沙箱标识", value: <CopyableIdentifier mask value={detail.id} /> },
        {
            label: "状态",
            value: (
                <Tag theme={statusMeta.theme} variant="light">
                    {statusMeta.label}
                </Tag>
            ),
        },
        { label: "供应商", value: sandboxProviderLabel(detail.provider) },
        { label: "区域", value: detail.region ?? <EmptyValue /> },
        { label: "Agent 会话", value: <CopyableIdentifier mask value={detail.agentSessionId} /> },
        { label: "运行标识", value: <CopyableIdentifier mask value={detail.runId} /> },
        { label: "环境镜像", value: detail.template ?? <EmptyValue /> },
        { label: "工作区根目录", value: detail.workspaceRoot ?? <EmptyValue /> },
        { label: "所属账号", value: detail.ownerId ?? <EmptyValue /> },
        { label: "工作区", value: detail.workspaceId ?? <EmptyValue /> },
        { label: "创建时间", value: formatDateTime(detail.createdAt) },
        { label: "启动时间", value: formatDateTime(detail.startedAt) },
        { label: "最近心跳", value: formatDateTime(detail.lastHeartbeatAt) },
        { label: "过期时间", value: formatDateTime(detail.expiresAt) },
        { label: "停止时间", value: formatDateTime(detail.stoppedAt) },
        {
            label: "异常",
            value: detail.errorCode ? (
                <div className="flex min-w-0 flex-col gap-1 text-xs">
                    <span className="font-mono">{detail.errorCode}</span>
                    <span className="text-[var(--td-text-color-secondary)]">{detail.errorMessage ?? "未填写"}</span>
                </div>
            ) : (
                <EmptyValue />
            ),
        },
    ];
    const operationColumns: TableProps<SandboxOperation>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    <span>{sandboxOperationTypeLabel(row.operationType)}</span>
                    {row.command ? (
                        <Tooltip content={row.command} placement="top-left">
                            <span className="max-w-[220px] truncate font-mono text-xs text-[var(--td-text-color-secondary)]">
                                {row.command}
                            </span>
                        </Tooltip>
                    ) : null}
                </div>
            ),
            colKey: "operationType",
            title: "类型 / 命令",
        },
        {
            cell: ({ row }) => {
                const operationStatus = sandboxOperationStatusMeta(row.status);

                return (
                    <Tag theme={operationStatus.theme} variant="light">
                        {operationStatus.label}
                    </Tag>
                );
            },
            colKey: "status",
            title: "状态",
        },
        {
            cell: ({ row }) => (row.exitCode === undefined ? <EmptyValue /> : row.exitCode),
            colKey: "exitCode",
            title: "退出码",
        },
        { cell: ({ row }) => formatDateTime(row.startedAt), colKey: "startedAt", title: "开始时间" },
        { cell: ({ row }) => formatDateTime(row.finishedAt), colKey: "finishedAt", title: "结束时间" },
        {
            cell: ({ row }) =>
                row.errorCode || row.errorMessage ? (
                    <div className="flex max-w-[220px] flex-col gap-1 text-xs">
                        {row.errorCode ? <span className="font-mono">{row.errorCode}</span> : null}
                        {row.errorMessage ? (
                            <span className="text-[var(--td-text-color-secondary)]">{row.errorMessage}</span>
                        ) : null}
                    </div>
                ) : (
                    <EmptyValue />
                ),
            colKey: "errorCode",
            title: "异常",
        },
        {
            cell: ({ row }) =>
                row.outputTruncated === undefined ? (
                    <EmptyValue />
                ) : row.outputTruncated ? (
                    <Tag theme="warning" variant="light">
                        已截断
                    </Tag>
                ) : (
                    "否"
                ),
            colKey: "outputTruncated",
            title: "输出截断",
        },
        {
            cell: ({ row }) =>
                row.stdoutRef || row.stderrRef ? (
                    <div className="flex min-w-0 flex-col gap-1">
                        {row.stdoutRef ? (
                            <div className="flex min-w-0 items-center gap-1">
                                <span className="shrink-0 text-xs text-[var(--td-text-color-secondary)]">stdout</span>
                                <CopyableIdentifier mask quiet value={row.stdoutRef} />
                            </div>
                        ) : null}
                        {row.stderrRef ? (
                            <div className="flex min-w-0 items-center gap-1">
                                <span className="shrink-0 text-xs text-[var(--td-text-color-secondary)]">stderr</span>
                                <CopyableIdentifier mask quiet value={row.stderrRef} />
                            </div>
                        ) : null}
                    </div>
                ) : (
                    <EmptyValue />
                ),
            colKey: "stdoutRef",
            title: "输出引用",
        },
    ];
    const showAccessDenied = !checkingAccess && !accessCheckFailed && !canAccess;

    return (
        <Drawer
            attach="body"
            closeBtn={!busy}
            closeOnEscKeydown={!busy}
            closeOnOverlayClick={!busy}
            destroyOnClose
            footer={false}
            header="沙箱详情"
            onClose={busy ? undefined : onClose}
            size="min(960px, 100vw)"
            visible
        >
            <div className="flex min-w-0 flex-col gap-6">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                        <span className="font-mono text-sm break-all">{detail.id}</span>
                        <span className="text-xs text-[var(--td-text-color-secondary)]">
                            {sandboxProviderLabel(detail.provider)} · {detail.template ?? "默认镜像"}
                        </span>
                    </div>
                    {canAccess && !busy ? (
                        <div className="flex flex-wrap items-center gap-2">
                            {sandboxCanStop(detail.status) ? (
                                <Button
                                    loading={stopMutation.isPending}
                                    onClick={() =>
                                        confirmGlobalDialog({
                                            confirmText: "停止",
                                            content: "停止后沙箱保留可恢复状态，需要恢复才能继续执行命令。",
                                            onConfirm: () => stopMutation.mutate(),
                                            title: "停止沙箱",
                                        })
                                    }
                                    size="small"
                                    variant="outline"
                                >
                                    停止
                                </Button>
                            ) : null}
                            {sandboxCanResume(detail.status) ? (
                                <Button
                                    loading={resumeMutation.isPending}
                                    onClick={() => resumeMutation.mutate()}
                                    size="small"
                                    variant="outline"
                                >
                                    恢复
                                </Button>
                            ) : null}
                            {sandboxCanDestroy(detail.status) ? (
                                <Button
                                    loading={deleteMutation.isPending}
                                    onClick={() =>
                                        confirmGlobalDialog({
                                            confirmText: "销毁",
                                            content: "销毁会删除供应商实例并保留终止审计记录，操作不可恢复。",
                                            danger: true,
                                            onConfirm: () => deleteMutation.mutate(),
                                            title: "销毁沙箱",
                                        })
                                    }
                                    size="small"
                                    theme="danger"
                                    variant="outline"
                                >
                                    销毁
                                </Button>
                            ) : null}
                        </div>
                    ) : null}
                </div>

                {checkingAccess ? <Alert message="正在确认当前账号与工作区。" theme="info" /> : null}
                {accessCheckFailed ? (
                    <Alert message={`无法确认当前账号：${consoleErrorMessage(sessionQuery.error)}`} theme="error" />
                ) : null}
                {showAccessDenied ? (
                    <Alert
                        message="该沙箱属于其他账号或工作区，当前接口不支持跨账号/跨工作区查看详情和操作。"
                        theme="warning"
                    />
                ) : null}
                {detailQuery.error && canAccess ? (
                    <Alert
                        message={`沙箱详情加载失败：${consoleErrorMessage(detailQuery.error)}`}
                        operation={
                            <Button onClick={() => void detailQuery.refetch()} size="small" variant="text">
                                重试
                            </Button>
                        }
                        theme="error"
                    />
                ) : null}
                {detailQuery.isPending && canAccess ? <Skeleton animation="gradient" theme="paragraph" /> : null}

                <DescriptionGrid columns={2} items={descriptionItems} />

                {canAccess ? (
                    <>
                        {canExec ? (
                            <section className="flex min-w-0 flex-col gap-3">
                                <div className="flex min-w-0 flex-col gap-1">
                                    <span className="text-base font-semibold">命令执行</span>
                                    <span className="text-xs text-[var(--td-text-color-secondary)]">
                                        仅发送低风险执行请求；中高风险命令需要审批，不会从当前控制台发起。
                                    </span>
                                </div>
                                <Form
                                    form={execForm}
                                    initialData={{
                                        command: "",
                                        timeoutSeconds: DEFAULT_TIMEOUT_SECONDS,
                                        workdir: "",
                                    }}
                                    labelAlign="top"
                                    layout="vertical"
                                    onSubmit={({ validateResult }) => {
                                        if (validateResult === true) {
                                            execMutation.mutate(execForm.getFieldsValue(true) as SandboxExecFormValues);
                                        }
                                    }}
                                >
                                    <Form.FormItem
                                        help="命令上限 16 KB（按 UTF-8 字节计算）。"
                                        label="命令"
                                        name="command"
                                        rules={[
                                            { message: "请输入要执行的命令。", required: true, whitespace: true },
                                            {
                                                message: "命令不能超过 16 KB。",
                                                validator: (value) =>
                                                    utf8ByteLength(String(value ?? "")) <= COMMAND_MAX_BYTES,
                                            },
                                        ]}
                                    >
                                        <Textarea
                                            autosize={{ maxRows: 10, minRows: 4 }}
                                            className="font-mono"
                                            placeholder="例如 ls -la"
                                        />
                                    </Form.FormItem>
                                    <div className="grid gap-x-4 sm:grid-cols-2">
                                        <Form.FormItem
                                            help="留空使用沙箱默认工作目录。"
                                            label="工作目录"
                                            name="workdir"
                                        >
                                            <Input placeholder="/workspace" />
                                        </Form.FormItem>
                                        <Form.FormItem
                                            label="超时（秒）"
                                            name="timeoutSeconds"
                                            rules={[
                                                {
                                                    message: "超时必须为 1 到 300 秒。",
                                                    required: true,
                                                    validator: (value) =>
                                                        Number(value) >= MIN_TIMEOUT_SECONDS &&
                                                        Number(value) <= MAX_TIMEOUT_SECONDS,
                                                },
                                            ]}
                                        >
                                            <InputNumber
                                                max={MAX_TIMEOUT_SECONDS}
                                                min={MIN_TIMEOUT_SECONDS}
                                                theme="normal"
                                            />
                                        </Form.FormItem>
                                    </div>
                                    <div className="flex justify-end">
                                        <Button
                                            disabled={execMutation.isPending}
                                            loading={execMutation.isPending}
                                            onClick={() => execForm.submit()}
                                            theme="primary"
                                        >
                                            执行低风险命令
                                        </Button>
                                    </div>
                                </Form>
                            </section>
                        ) : (
                            <Alert message="当前状态不开放命令执行，仅在已就绪或运行中可执行。" theme="info" />
                        )}

                        {execMutation.data ? <ExecResultPanel result={execMutation.data} /> : null}

                        <section className="flex min-w-0 flex-col gap-3">
                            <div className="flex min-w-0 flex-col gap-1">
                                <span className="text-base font-semibold">操作记录</span>
                                <span className="text-xs text-[var(--td-text-color-secondary)]">
                                    仅展示输出引用，不读取 stdout/stderr 正文。
                                </span>
                            </div>
                            <ConsoleTable
                                cardless
                                columns={operationColumns}
                                data={operationsQuery.data ?? []}
                                error={operationsQuery.error}
                                loading={operationsQuery.isPending}
                                onRetry={() => void operationsQuery.refetch()}
                                rowKey="id"
                            />
                        </section>
                    </>
                ) : null}
            </div>
        </Drawer>
    );
}

// 执行结果只渲染本次接口返回值，不复用操作记录里的输出引用。
function ExecResultPanel({ result }: { result: SandboxExecResult }) {
    const statusMeta = sandboxOperationStatusMeta(result.status);

    return (
        <section className="flex min-w-0 flex-col gap-3">
            <div className="flex min-w-0 flex-col gap-1">
                <span className="text-base font-semibold">执行结果</span>
                <span className="text-xs text-[var(--td-text-color-secondary)]">
                    结果来自本次执行接口返回值，不会被操作记录列表重复读取。
                </span>
            </div>
            <DescriptionGrid
                columns={2}
                items={[
                    {
                        label: "状态",
                        value: (
                            <Tag theme={statusMeta.theme} variant="light">
                                {statusMeta.label}
                            </Tag>
                        ),
                    },
                    { label: "退出码", value: result.exitCode === undefined ? <EmptyValue /> : result.exitCode },
                    { label: "开始时间", value: formatDateTime(result.startedAt) },
                    { label: "结束时间", value: formatDateTime(result.finishedAt) },
                    {
                        label: "输出截断",
                        value:
                            result.outputTruncated === undefined ? (
                                <EmptyValue />
                            ) : result.outputTruncated ? (
                                <Tag theme="warning" variant="light">
                                    已截断
                                </Tag>
                            ) : (
                                "否"
                            ),
                    },
                    { label: "操作标识", value: <CopyableIdentifier mask value={result.operationId} /> },
                ]}
            />
            <div className="grid gap-3 lg:grid-cols-2">
                <ExecOutput label="标准输出" value={result.stdout} />
                <ExecOutput label="标准错误" value={result.stderr} />
            </div>
        </section>
    );
}

// 无输出时仍渲染面板，保持执行结果区域布局稳定。
function ExecOutput({ label, value }: { label: string; value?: string }) {
    return (
        <div className="flex min-w-0 flex-col gap-2">
            <span className="text-sm font-medium">{label}</span>
            <pre className="m-0 max-h-[280px] overflow-auto rounded-lg border border-[var(--td-component-stroke)] bg-[var(--td-bg-color-secondarycontainer)] p-3 font-mono text-xs leading-5 break-words whitespace-pre-wrap">
                {value?.length ? value : "无输出"}
            </pre>
        </div>
    );
}

// 前端按 UTF-8 字节校验，比后端字符长度限制更严格。
function utf8ByteLength(value: string): number {
    return new TextEncoder().encode(value).length;
}
