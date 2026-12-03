"use client";

import { useRef } from "react";

import { useParams } from "next/navigation";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Form, Input, InputNumber, Select } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";

import { consoleErrorMessage } from "../../../../composables/_errors";
import { formatPath } from "../../../../composables/_format";
import { useConsoleSession } from "../../../../composables/_session";
import { IdentityDialogFooter } from "../../../identity/components/identity-dialog-footer";
import { type Sandbox, type SandboxCreateInput, listAgentSessions, listMyAgentSessions } from "../../composables/_dans";
import {
    AGENT_MY_SANDBOXES_KEY,
    AGENT_SANDBOXES_KEY,
    DANS_AGENT_SESSIONS_KEY,
    DANS_MY_AGENT_SESSIONS_KEY,
} from "../../composables/_query-keys";
import { createSandboxWithIdempotency } from "../composables/_sandbox-create";
import { SANDBOX_PROVIDER_OPTIONS, sandboxStatusMeta } from "../composables/_sandbox-display";

const DEFAULT_TTL_SECONDS = 24 * 60 * 60;
const MIN_TTL_SECONDS = 60;
const MAX_TTL_SECONDS = 86400;

type SandboxCreateFormValues = {
    agentSessionId: string;
    provider: string;
    runId?: string;
    template?: string;
    ttlSeconds?: number;
};

const INITIAL_VALUES: SandboxCreateFormValues = {
    agentSessionId: "",
    provider: "agentrun",
    ttlSeconds: DEFAULT_TTL_SECONDS,
};

type SandboxCreateDialogProps = {
    onClose: () => void;
    onCreated: (sandbox: Sandbox) => void;
    open: boolean;
    scope?: "all" | "mine";
};

// 创建沙箱只接受当前账号和当前工作区的会话，并补齐生成客户端缺失的幂等键。
export function SandboxCreateDialog({ onClose, onCreated, open, scope = "all" }: SandboxCreateDialogProps) {
    const isMine = scope === "mine";
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const [form] = Form.useForm();
    const idempotencyRef = useRef<{ fingerprint?: string; key?: string }>({});
    const { workspace } = useParams<{ workspace: string }>();
    const activeWorkspace = workspace ? formatPath(workspace) : undefined;
    const sessionContext = useConsoleSession();
    const username = sessionContext.data?.username;
    const sessionsQuery = useQuery({
        queryFn: () => (isMine ? listMyAgentSessions(100) : listAgentSessions(100)),
        queryKey: isMine ? DANS_MY_AGENT_SESSIONS_KEY : DANS_AGENT_SESSIONS_KEY,
    });
    const createMutation = useMutation({
        mutationFn: async (values: SandboxCreateFormValues) => {
            const input: SandboxCreateInput = {
                agentSessionId: values.agentSessionId.trim(),
                provider: values.provider,
                ttlSeconds: values.ttlSeconds,
            };

            if (values.template?.trim()) {
                input.template = values.template.trim();
            }

            if (values.runId?.trim()) {
                input.runId = values.runId.trim();
            }

            // 输入不变时复用同一幂等键，失败重试不会重复创建沙箱。
            const fingerprint = JSON.stringify(input);
            if (idempotencyRef.current.fingerprint !== fingerprint) {
                idempotencyRef.current = { fingerprint, key: crypto.randomUUID() };
            }
            const idempotencyKey = idempotencyRef.current.key;
            if (!idempotencyKey) {
                throw new Error("缺少沙箱创建幂等键。");
            }

            return createSandboxWithIdempotency(input, idempotencyKey);
        },
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: (sandbox) => {
            idempotencyRef.current = {};
            prompt.success({ content: `沙箱已创建，当前状态：${sandboxStatusMeta(sandbox.status).label}。` });
            void queryClient.invalidateQueries({ queryKey: AGENT_SANDBOXES_KEY });
            void queryClient.invalidateQueries({ queryKey: AGENT_MY_SANDBOXES_KEY });
            onCreated(sandbox);
            onClose();
        },
    });

    // 只保留当前账号与当前工作区匹配的会话，与沙箱接口的归属校验保持一致。
    const sessionOptions = (sessionsQuery.data?.items ?? [])
        .filter(
            (session) =>
                Boolean(username && activeWorkspace) &&
                session.ownerId === username &&
                session.workspaceId === activeWorkspace,
        )
        .map((session) => ({
            label: `${session.title?.trim() || session.id} · ${session.id}`,
            value: session.id,
        }));

    const close = () => {
        if (!createMutation.isPending) {
            onClose();
        }
    };

    return (
        <GlobalDialog
            confirmLoading={createMutation.isPending}
            footer={
                <IdentityDialogFooter
                    onCancel={close}
                    onSubmit={() => form.submit()}
                    pending={createMutation.isPending}
                    submitLabel="创建沙箱"
                />
            }
            onClose={close}
            open={open}
            title="新建沙箱"
            width="min(680px, calc(100vw - 32px))"
        >
            <Form
                form={form}
                initialData={INITIAL_VALUES}
                labelAlign="top"
                layout="vertical"
                onSubmit={({ validateResult }) => {
                    if (validateResult === true) {
                        createMutation.mutate(form.getFieldsValue(true) as SandboxCreateFormValues);
                    }
                }}
            >
                <div className="grid gap-x-4 sm:grid-cols-2">
                    <Form.FormItem
                        className="sm:col-span-2"
                        help="仅列出当前工作区中属于当前账号的 Agent 会话。"
                        label="Agent 会话"
                        name="agentSessionId"
                        rules={[{ message: "请选择 Agent 会话。", required: true }]}
                    >
                        <Select
                            filterable
                            loading={sessionsQuery.isPending}
                            options={sessionOptions}
                            placeholder="选择 Agent 会话"
                            valueType="value"
                        />
                    </Form.FormItem>
                    <Form.FormItem
                        label="供应商"
                        name="provider"
                        rules={[{ message: "请选择沙箱供应商。", required: true }]}
                    >
                        <Select options={[...SANDBOX_PROVIDER_OPTIONS]} valueType="value" />
                    </Form.FormItem>
                    <Form.FormItem help="留空使用服务端配置的默认镜像。" label="环境镜像" name="template">
                        <Input placeholder="默认环境镜像" />
                    </Form.FormItem>
                    <Form.FormItem help="可选，必须属于所选 Agent 会话。" label="运行标识" name="runId">
                        <Input placeholder="Agent 运行 UUID" />
                    </Form.FormItem>
                    <Form.FormItem help="区域由服务端配置，不支持在前端指定。" label="区域">
                        <Input disabled placeholder="由服务端配置" />
                    </Form.FormItem>
                    <Form.FormItem
                        className="sm:col-span-2"
                        help="允许 60 秒到 24 小时，服务端可能按供应商配置进一步限制。"
                        label="有效期（秒）"
                        name="ttlSeconds"
                        rules={[
                            {
                                message: "有效期必须在 60 到 86400 秒之间。",
                                required: true,
                                validator: (value) =>
                                    Number(value) >= MIN_TTL_SECONDS && Number(value) <= MAX_TTL_SECONDS,
                            },
                        ]}
                    >
                        <InputNumber max={MAX_TTL_SECONDS} min={MIN_TTL_SECONDS} theme="normal" />
                    </Form.FormItem>
                </div>
            </Form>
            {sessionsQuery.error ? (
                <Alert
                    className="mt-3"
                    message={`会话列表加载失败：${consoleErrorMessage(sessionsQuery.error)}`}
                    theme="error"
                />
            ) : null}
            {sessionContext.error ? (
                <Alert
                    className="mt-3"
                    message={`无法确认当前账号：${consoleErrorMessage(sessionContext.error)}`}
                    theme="error"
                />
            ) : null}
            {!sessionsQuery.isPending &&
            !sessionsQuery.error &&
            !sessionContext.isPending &&
            !sessionContext.error &&
            sessionOptions.length === 0 ? (
                <Alert
                    className="mt-3"
                    message="当前工作区没有属于当前账号的 Agent 会话，无法创建沙箱。"
                    theme="warning"
                />
            ) : null}
            <div className="mt-3">
                <Button
                    disabled={createMutation.isPending || sessionsQuery.isPending}
                    loading={sessionsQuery.isFetching}
                    onClick={() => void sessionsQuery.refetch()}
                    size="small"
                    variant="text"
                >
                    刷新会话列表
                </Button>
            </div>
        </GlobalDialog>
    );
}
