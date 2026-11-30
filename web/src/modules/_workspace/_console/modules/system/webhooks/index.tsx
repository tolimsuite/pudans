"use client";

import { type ReactNode, useState } from "react";

import { type Webhook, apiClient } from "@pudans-dev/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    AddIcon,
    CloseIcon,
    DeleteIcon,
    HelpCircleIcon,
    MoreIcon,
    PlayCircleIcon,
    PoweroffIcon,
    RefreshIcon,
    TaskDoubleIcon,
} from "tdesign-icons-react";
import {
    Button,
    Card,
    Col,
    Dropdown,
    Empty,
    Form,
    Input,
    InputNumber,
    Row,
    Select,
    Skeleton,
    Space,
    Switch,
    Tag,
    Textarea,
    Tooltip,
} from "tdesign-react";
import type { DropdownOption, PaginationProps, TableProps, TdOptionProps } from "tdesign-react";

import { GlobalDialog, confirmGlobalDialog } from "@/components/ui";
import { usePagination } from "@/hooks/table/use-pagination";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { usePermission } from "@/hooks/utils/use-permission";

import { ConsoleTable } from "../../../components/console-table";
import { CopyableIdentifier } from "../../../components/copyable-identifier";
import { EmptyValue } from "../../../components/empty-value";
import { ObjectDetails } from "../../../components/object-details";
import { PageBreadcrumb } from "../../../components/page-breadcrumb";
import { consoleErrorMessage } from "../../../composables/_errors";
import { useConsoleSession } from "../../../composables/_session";
import { IdentityDialogFooter } from "../../identity/components/identity-dialog-footer";
import { WebhookTypePicker } from "./components/webhook-type-picker";
import {
    type WebhookDeliveryType,
    isFeishuWebhookUrl,
    maskWebhookUrl,
    webhookDeliveryTypeLabel,
    webhookDeliveryTypeOf,
} from "./composables/_webhooks";

type WebhookSpec = {
    description?: string;
    deliveryType?: string;
    enabled?: boolean;
    events?: string[];
    failureCount?: number;
    headers?: Record<string, string>;
    lastDeliveredAt?: string;
    lastDeliveryStatus?: string;
    maxAttempts?: number;
    timeoutMillis?: number;
    url?: string;
};

type WebhookRecord = Omit<Webhook, "spec"> & {
    spec?: WebhookSpec;
};

type WebhookFormValues = {
    description?: string;
    enabled?: boolean;
    events?: string[];
    maxAttempts?: number;
    name: string;
    secret?: string;
    timeoutMillis?: number;
    url: string;
};

type WebhookEditorState = {
    deliveryType: WebhookDeliveryType;
    record?: WebhookRecord;
};

type WebhookStatusFilter = "all" | "disabled" | "enabled" | "failed";

type WebhookBulkFailure = {
    message: string;
    name: string;
};

type WebhookBulkResult = {
    changed: number;
    failures: WebhookBulkFailure[];
    total: number;
};

const WEBHOOK_PERMISSIONS = {
    create: "webhooks:create",
    delete: "webhooks:delete",
    manage: "webhooks:manage",
    update: "webhooks:update",
    view: "webhooks:view",
};

// 扩展列表缺少专用分页接口，一次取足够条目后在前端筛选与分页。
const WEBHOOK_LIST_SIZE = 1000;
const WEBHOOK_PAGE_SIZE = 20;
const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_TIMEOUT_MILLIS = 5000;

const WEBHOOK_EVENT_ALL = "*";

const WEBHOOK_EVENTS: TdOptionProps[] = [
    { checkAll: true, label: "全部事件", value: WEBHOOK_EVENT_ALL },
    { label: "用户创建", value: "user.created" },
    { label: "用户更新", value: "user.updated" },
    { label: "用户删除", value: "user.deleted" },
    { label: "用户组变更", value: "user.group.changed" },
    { label: "临时角色授权", value: "temprole.applied" },
    { label: "临时角色到期", value: "temprole.expired" },
    { label: "直播源状态变更", value: "live.source.state.changed" },
];
const WEBHOOK_EVENT_VALUES = WEBHOOK_EVENTS.flatMap((event) =>
    !event.checkAll && typeof event.value === "string" ? [event.value] : [],
);

function allWebhookEventsSelected(events: readonly string[]) {
    return (
        events.length === WEBHOOK_EVENT_VALUES.length && WEBHOOK_EVENT_VALUES.every((event) => events.includes(event))
    );
}

const WEBHOOK_STATUS_FILTERS = [
    { label: "全部状态", value: "all" },
    { label: "已启用", value: "enabled" },
    { label: "已停用", value: "disabled" },
    { label: "最近投递失败", value: "failed" },
];

const EVENTS_HINT = "全部事件表示订阅所有类型；未列出的事件名可在后端补充后在此选择。";
const SECRET_HINT = "签名密钥加密保存，留空表示沿用已保存的密钥。";
const TIMEOUT_HINT = "单次投递等待响应的最长时间。";
const FEISHU_SECRET_HINT = "飞书群自定义机器人 Webhook 的签名密钥，加密保存；未开启签名校验时留空。";

function webhookEnabled(record: WebhookRecord) {
    return record.spec?.enabled !== false;
}

function buildWebhookPayload(name: string, spec: WebhookSpec): Webhook {
    return {
        apiVersion: "pudans.tolim.cn/v1alpha1",
        kind: "Webhook",
        metadata: { name },
        spec,
    } as unknown as Webhook;
}

async function setWebhookEnabled(name: string, enabled: boolean) {
    await apiClient.webhook.patchWebhook({
        jsonPatchInner: [{ op: "add", path: "/spec/enabled", value: enabled }],
        name,
    });
}

async function runBulkWebhookAction(
    records: WebhookRecord[],
    action: (record: WebhookRecord) => Promise<unknown>,
): Promise<WebhookBulkResult> {
    const results = await Promise.allSettled(records.map((record) => action(record)));
    const failures: WebhookBulkFailure[] = [];
    let changed = 0;

    results.forEach((result, index) => {
        if (result.status === "rejected") {
            failures.push({
                message: consoleErrorMessage(result.reason),
                name: records[index]?.metadata.name ?? "未知 Webhook",
            });
            return;
        }

        changed += 1;
    });

    return { changed, failures, total: records.length };
}

export function WebhooksView() {
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const sessionQuery = useConsoleSession();
    const { allowed: canView, can } = usePermission(
        { permissions: sessionQuery.data?.uiPermissions },
        WEBHOOK_PERMISSIONS.view,
    );
    const canManage = can(WEBHOOK_PERMISSIONS.manage);
    const canCreate = can(WEBHOOK_PERMISSIONS.create);
    const canUpdate = can(WEBHOOK_PERMISSIONS.update);
    const canDelete = can(WEBHOOK_PERMISSIONS.delete);
    const canBatchEdit = canUpdate || canManage;
    const canBatchDelete = canDelete || canManage;
    const canBatch = canBatchEdit || canBatchDelete;
    const [keyword, setKeyword] = useState("");
    const [statusFilter, setStatusFilter] = useState<WebhookStatusFilter>("all");
    const [editor, setEditor] = useState<WebhookEditorState>();
    const [pickerOpen, setPickerOpen] = useState(false);
    const [detailName, setDetailName] = useState<string>();
    const [selectedKeys, setSelectedKeys] = useState<(string | number)[]>([]);
    const webhooksQuery = useQuery({
        enabled: sessionQuery.isSuccess && canView,
        queryFn: async () => (await apiClient.webhook.listWebhook({ page: 1, size: WEBHOOK_LIST_SIZE })).data,
        queryKey: ["console", "webhooks", "list"],
    });
    const records = (webhooksQuery.data?.items ?? []) as unknown as WebhookRecord[];
    const selectedNames = new Set(selectedKeys.map(String));
    const selectedRecords = records.filter((record) => selectedNames.has(record.metadata.name));
    const trimmedKeyword = keyword.trim().toLowerCase();
    const filteredRecords = records.filter((record) => {
        if (statusFilter === "enabled" && !webhookEnabled(record)) {
            return false;
        }

        if (statusFilter === "disabled" && webhookEnabled(record)) {
            return false;
        }

        if (statusFilter === "failed" && record.spec?.lastDeliveryStatus !== "FAILURE") {
            return false;
        }

        if (!trimmedKeyword) {
            return true;
        }

        return [
            record.metadata.name,
            webhookDeliveryTypeLabel(record.spec?.deliveryType, record.spec?.url),
            record.spec?.url ?? "",
            record.spec?.description ?? "",
        ].some((value) => value.toLowerCase().includes(trimmedKeyword));
    });
    const pagination = usePagination({ initialPageSize: WEBHOOK_PAGE_SIZE, total: filteredRecords.length });
    const pagedRecords = filteredRecords.slice(
        (pagination.page - 1) * pagination.pageSize,
        pagination.page * pagination.pageSize,
    );
    const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["console", "webhooks"] });
    const keepFailedSelection = (failures: WebhookBulkFailure[]) => {
        const failedNames = new Set(failures.map((failure) => failure.name));

        setSelectedKeys((keys) => keys.filter((key) => failedNames.has(String(key))));
    };
    const promptBulkFailures = (result: WebhookBulkResult, title: string) => {
        prompt.warning({
            content: (
                <div className="grid gap-1">
                    {result.failures.slice(0, 8).map((failure) => (
                        <div key={failure.name}>
                            {failure.name}：{failure.message}
                        </div>
                    ))}
                    {result.failures.length > 8 ? (
                        <div>另有 {result.failures.length - 8} 个 Webhook 处理失败。</div>
                    ) : null}
                </div>
            ),
            duration: 8000,
            title,
        });
    };
    const saveWebhook = useMutation({
        mutationFn: async (payload: {
            deliveryType: WebhookDeliveryType;
            record?: WebhookRecord;
            values: WebhookFormValues;
        }) => {
            const spec: WebhookSpec = {
                description: payload.values.description,
                deliveryType: payload.deliveryType,
                enabled: payload.values.enabled ?? true,
                events: payload.values.events ?? [],
                failureCount: payload.record?.spec?.failureCount ?? 0,
                headers: payload.record?.spec?.headers ?? {},
                lastDeliveredAt: payload.record?.spec?.lastDeliveredAt,
                lastDeliveryStatus: payload.record?.spec?.lastDeliveryStatus,
                maxAttempts: payload.values.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
                timeoutMillis: payload.values.timeoutMillis ?? DEFAULT_TIMEOUT_MILLIS,
                url: payload.values.url,
                ...(payload.values.secret ? { secret: payload.values.secret } : {}),
            };
            const name = payload.record?.metadata.name ?? payload.values.name;

            if (payload.record) {
                await apiClient.webhook.updateWebhook({ name, webhook: buildWebhookPayload(name, spec) });
                return;
            }

            await apiClient.webhook.createWebhook({ webhook: buildWebhookPayload(name, spec) });
        },
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: () => {
            prompt.success({ content: "Webhook 已保存。" });
            invalidate();
            setEditor(undefined);
        },
    });
    const toggleWebhook = useMutation({
        mutationFn: (record: WebhookRecord) => setWebhookEnabled(record.metadata.name, !webhookEnabled(record)),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: () => {
            prompt.success({ content: "状态已更新。" });
            invalidate();
        },
    });
    const deleteWebhook = useMutation({
        mutationFn: async (name: string) => apiClient.webhook.deleteWebhook({ name }),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: (_, name) => {
            prompt.success({ content: "Webhook 已删除。" });
            setSelectedKeys((keys) => keys.filter((key) => String(key) !== name));
            invalidate();
        },
    });
    const batchDeleteWebhooks = useMutation({
        mutationFn: (records: WebhookRecord[]) =>
            runBulkWebhookAction(records, (record) => apiClient.webhook.deleteWebhook({ name: record.metadata.name })),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: (result) => {
            invalidate();

            if (result.failures.length > 0) {
                keepFailedSelection(result.failures);
                promptBulkFailures(result, `已删除 ${result.changed} 个 Webhook，${result.failures.length} 个失败`);
                return;
            }

            prompt.success({ content: `已删除 ${result.total} 个 Webhook。` });
            setSelectedKeys([]);
        },
    });
    const batchSetWebhookEnabled = useMutation({
        mutationFn: async ({ enabled, records: targets }: { enabled: boolean; records: WebhookRecord[] }) => {
            const actionable = targets.filter((record) => webhookEnabled(record) !== enabled);
            const result = await runBulkWebhookAction(actionable, (record) =>
                setWebhookEnabled(record.metadata.name, enabled),
            );

            return { ...result, enabled, skipped: targets.length - actionable.length };
        },
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: (result) => {
            const actionLabel = result.enabled ? "启用" : "停用";
            const skippedSuffix = result.skipped > 0 ? `，${result.skipped} 个已是目标状态` : "";

            invalidate();

            if (result.failures.length > 0) {
                keepFailedSelection(result.failures);
                promptBulkFailures(
                    result,
                    `已${actionLabel} ${result.changed} 个 Webhook，${result.failures.length} 个失败${skippedSuffix}`,
                );
                return;
            }

            setSelectedKeys([]);

            if (result.changed === 0) {
                prompt.info({ content: "所选 Webhook 已是目标状态。" });
                return;
            }

            prompt.success({ content: `已${actionLabel} ${result.changed} 个 Webhook${skippedSuffix}。` });
        },
    });
    const batchPending = batchDeleteWebhooks.isPending || batchSetWebhookEnabled.isPending;
    const rowActionsPending = toggleWebhook.isPending || deleteWebhook.isPending || batchPending;
    const refresh = () => void webhooksQuery.refetch();
    const confirmDelete = (record: WebhookRecord) => {
        if (rowActionsPending) {
            return;
        }

        confirmGlobalDialog({
            cancelText: "取消",
            confirmText: "删除",
            content: `确定删除 ${record.metadata.name} 吗？删除后不再向该地址投递事件。`,
            danger: true,
            onConfirm: () => void deleteWebhook.mutateAsync(record.metadata.name),
            title: "删除 Webhook",
        });
    };
    const confirmBatchDelete = (records: WebhookRecord[]) => {
        if (batchPending) {
            return;
        }

        confirmGlobalDialog({
            cancelText: "取消",
            confirmText: "删除",
            content: `确定删除选中的 ${records.length} 个 Webhook 吗？删除后不再向这些地址投递事件。`,
            danger: true,
            onConfirm: () => batchDeleteWebhooks.mutate(records),
            title: "批量删除 Webhook",
        });
    };
    const confirmBulkStatus = (enabled: boolean, records: WebhookRecord[]) => {
        if (batchPending) {
            return;
        }

        confirmGlobalDialog({
            cancelText: "取消",
            confirmText: enabled ? "批量启用" : "批量停用",
            content: `将会${enabled ? "启用" : "停用"}选中的 ${records.length} 个 Webhook，${
                enabled ? "已启用" : "已停用"
            }的会自动跳过。`,
            danger: !enabled,
            onConfirm: () => batchSetWebhookEnabled.mutate({ enabled, records }),
            title: enabled ? "批量启用 Webhook" : "批量停用 Webhook",
        });
    };
    const rowActions = (record: WebhookRecord): DropdownOption[] => {
        const actions: DropdownOption[] = [{ content: "查看详情", value: "detail" }];

        if (canBatchEdit) {
            actions.push({ content: "编辑", disabled: rowActionsPending, value: "edit" });
            actions.push({
                content: webhookEnabled(record) ? "停用" : "启用",
                disabled: rowActionsPending,
                value: "toggle",
            });
        }

        if (canBatchDelete) {
            actions.push(
                { divider: true, value: "divider" },
                { content: "删除", disabled: rowActionsPending, theme: "error", value: "delete" },
            );
        }

        return actions;
    };
    const handleRowAction = (record: WebhookRecord, action: string) => {
        if (action === "detail") {
            setDetailName(record.metadata.name);
            return;
        }

        if (action === "edit") {
            setEditor({
                deliveryType: webhookDeliveryTypeOf(record.spec?.deliveryType, record.spec?.url),
                record,
            });
            return;
        }

        if (action === "toggle") {
            if (!rowActionsPending) {
                toggleWebhook.mutate(record);
            }
            return;
        }

        if (action === "delete") {
            if (!rowActionsPending) {
                confirmDelete(record);
            }
        }
    };
    const columns: NonNullable<TableProps<WebhookRecord>["columns"]> = [
        ...(canBatch
            ? [
                  {
                      colKey: "row-select",
                      fixed: "left" as const,
                      type: "multiple" as const,
                      width: 48,
                  },
              ]
            : []),
        {
            cell: ({ row }) => <span className="font-medium">{row.metadata.name}</span>,
            colKey: "name",
            title: "名称",
            width: 200,
        },
        {
            cell: ({ row }) => {
                const deliveryType = webhookDeliveryTypeOf(row.spec?.deliveryType, row.spec?.url);

                return (
                    <Tag theme={deliveryType === "FEISHU" ? "primary" : "default"} variant="light">
                        {webhookDeliveryTypeLabel(row.spec?.deliveryType, row.spec?.url)}
                    </Tag>
                );
            },
            colKey: "deliveryType",
            title: "投递类型",
            width: 140,
        },
        {
            cell: ({ row }) => {
                const url = row.spec?.url;

                if (!url) {
                    return <EmptyValue />;
                }

                return (
                    <CopyableIdentifier
                        className="w-full max-w-[520px] [&_button]:shrink-0"
                        display={<span className="min-w-0 truncate font-mono text-xs">{maskWebhookUrl(url)}</span>}
                        value={url}
                    />
                );
            },
            colKey: "url",
            title: "URL",
        },
        {
            cell: ({ row }) => (
                <Tag theme={webhookEnabled(row) ? "success" : "default"} variant="light">
                    {webhookEnabled(row) ? "启用" : "停用"}
                </Tag>
            ),
            colKey: "enabled",
            title: "状态",
            width: 120,
        },
        {
            align: "right",
            cell: ({ row }) => {
                const actions = rowActions(row);

                if (actions.length === 0) {
                    return <EmptyValue text="无可用操作" />;
                }

                return (
                    <div className="flex justify-end">
                        <Dropdown
                            onClick={(option) => handleRowAction(row, String(option.value))}
                            options={actions}
                            placement="bottom-right"
                            trigger="click"
                        >
                            <Button
                                aria-label={`${row.metadata.name} 操作`}
                                icon={<MoreIcon />}
                                shape="square"
                                size="small"
                                variant="text"
                            />
                        </Dropdown>
                    </div>
                );
            },
            colKey: "operations",
            fixed: "right",
            title: "操作",
            width: 100,
        },
    ];
    const bulkItems: DropdownOption[] = [];

    if (canBatchEdit) {
        bulkItems.push(
            { content: "批量启用", prefixIcon: <PlayCircleIcon />, value: "enable" },
            { content: "批量停用", prefixIcon: <PoweroffIcon />, theme: "error", value: "disable" },
        );
    }

    if (canBatchDelete) {
        bulkItems.push({ content: "批量删除", prefixIcon: <DeleteIcon />, theme: "error", value: "delete" });
    }

    bulkItems.push(
        { divider: true, value: "divider" },
        { content: "取消选择", prefixIcon: <CloseIcon />, value: "clear" },
    );

    const handleBulkAction = (action: string) => {
        if (batchPending) {
            return;
        }

        if (action === "clear") {
            setSelectedKeys([]);
            return;
        }

        if (selectedRecords.length === 0) {
            return;
        }

        if (action === "delete") {
            confirmBatchDelete(selectedRecords);
        } else if (action === "enable") {
            confirmBulkStatus(true, selectedRecords);
        } else if (action === "disable") {
            confirmBulkStatus(false, selectedRecords);
        }
    };

    let body: ReactNode;

    if (sessionQuery.isPending) {
        body = <Skeleton animation="gradient" theme="paragraph" />;
    } else if (sessionQuery.error) {
        body = (
            <div className="flex min-h-[520px] flex-col items-center justify-center">
                <Empty
                    action={
                        <Button onClick={() => void sessionQuery.refetch()} variant="outline">
                            重试
                        </Button>
                    }
                    description={consoleErrorMessage(sessionQuery.error)}
                    type="network-error"
                />
            </div>
        );
    } else if (!canView) {
        body = (
            <div className="flex min-h-[520px] flex-col items-center justify-center">
                <Empty description="当前账号没有查看 Webhook 的权限。" type="fail" />
            </div>
        );
    } else if (webhooksQuery.isSuccess && records.length === 0) {
        body = (
            <div className="flex min-h-[520px] flex-col items-center justify-center">
                <Empty
                    action={
                        canCreate || canManage ? (
                            <Button
                                icon={<AddIcon />}
                                onClick={() => setPickerOpen(true)}
                                style={{ borderStyle: "dashed", height: 120, width: 160 }}
                                theme="primary"
                                variant="outline"
                            >
                                新建 Webhook
                            </Button>
                        ) : undefined
                    }
                    description="暂无 Webhook 配置"
                />
            </div>
        );
    } else {
        body = (
            <ConsoleTable<WebhookRecord>
                cardless
                columns={columns}
                data={pagedRecords}
                error={webhooksQuery.error}
                loading={webhooksQuery.isPending}
                onRetry={webhooksQuery.error ? refresh : undefined}
                pagination={webhookPaginationConfig(pagination, filteredRecords.length)}
                rowKey="metadata.name"
                tableProps={{
                    onSelectChange: (keys) => setSelectedKeys(keys),
                    reserveSelectedRowOnPaginate: true,
                    selectedRowKeys: selectedKeys,
                }}
                title="Webhook 列表"
                toolbar={
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                            <Input
                                className="w-full sm:w-[280px]"
                                clearable
                                onChange={(value) => {
                                    setKeyword(value);
                                    setSelectedKeys([]);
                                    pagination.setPage(1);
                                }}
                                placeholder="搜索名称、类型、地址或描述"
                                value={keyword}
                            />
                            <Select
                                className="w-full sm:w-40"
                                clearable={false}
                                onChange={(value) => {
                                    setStatusFilter(String(value) as WebhookStatusFilter);
                                    setSelectedKeys([]);
                                    pagination.setPage(1);
                                }}
                                options={WEBHOOK_STATUS_FILTERS}
                                value={statusFilter}
                            />
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                            {canBatch ? (
                                <Dropdown
                                    disabled={selectedRecords.length === 0 || batchPending}
                                    onClick={(option) => handleBulkAction(String(option.value))}
                                    options={bulkItems}
                                    placement="bottom-right"
                                    trigger="click"
                                >
                                    <Button
                                        disabled={selectedRecords.length === 0 || batchPending}
                                        icon={<TaskDoubleIcon />}
                                        loading={batchPending}
                                        variant="outline"
                                    >
                                        批量操作
                                    </Button>
                                </Dropdown>
                            ) : null}
                            <span className="text-xs text-[var(--td-text-color-placeholder)]">
                                共 {filteredRecords.length} 条
                            </span>
                        </div>
                    </div>
                }
            />
        );
    }

    return (
        <>
            <div className="flex min-w-0 flex-col">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                    <PageBreadcrumb current="Webhook" parents={["系统设置"]} />
                    <Space size={8}>
                        <Button
                            icon={<RefreshIcon />}
                            loading={webhooksQuery.isFetching}
                            onClick={refresh}
                            variant="outline"
                        >
                            刷新
                        </Button>
                        {canCreate || canManage ? (
                            <Button icon={<AddIcon />} onClick={() => setPickerOpen(true)} theme="primary">
                                新建 Webhook
                            </Button>
                        ) : null}
                    </Space>
                </div>
                <Card
                    bodyStyle={{ padding: 24 }}
                    style={{ backgroundColor: "var(--td-bg-color-container)", borderRadius: 8, minHeight: 600 }}
                >
                    {body}
                </Card>
            </div>
            {editor ? (
                <WebhookEditorDialog
                    deliveryType={editor.deliveryType}
                    key={editor.record?.metadata.name ?? `${editor.deliveryType}-new`}
                    onClose={() => setEditor(undefined)}
                    onSubmit={(values) =>
                        saveWebhook.mutate({
                            deliveryType: editor.deliveryType,
                            record: editor.record,
                            values,
                        })
                    }
                    pending={saveWebhook.isPending}
                    record={editor.record}
                />
            ) : null}
            <WebhookTypePicker
                onClose={() => setPickerOpen(false)}
                onSelect={(deliveryType) => {
                    setPickerOpen(false);
                    setEditor({ deliveryType });
                }}
                open={pickerOpen}
            />
            {detailName ? <WebhookDetailDialog name={detailName} onClose={() => setDetailName(undefined)} /> : null}
        </>
    );
}

type WebhookDetailDialogProps = {
    name: string;
    onClose: () => void;
};

// 详情走 GET 单条接口，避免列表缓存过期时展示旧数据。
function WebhookDetailDialog({ name, onClose }: WebhookDetailDialogProps) {
    const detailQuery = useQuery({
        queryFn: async () => (await apiClient.webhook.getWebhook({ name })).data as unknown as WebhookRecord,
        queryKey: ["console", "webhooks", "detail", name],
    });
    const detail = detailQuery.data
        ? {
              ...detailQuery.data,
              spec: detailQuery.data.spec
                  ? {
                        ...detailQuery.data.spec,
                        deliveryType: webhookDeliveryTypeLabel(
                            detailQuery.data.spec.deliveryType,
                            detailQuery.data.spec.url,
                        ),
                        url: detailQuery.data.spec.url?.trim() ? (
                            <CopyableIdentifier
                                className="w-full max-w-[520px] [&_button]:shrink-0"
                                display={
                                    <span className="min-w-0 truncate font-mono text-xs">
                                        {maskWebhookUrl(detailQuery.data.spec.url)}
                                    </span>
                                }
                                value={detailQuery.data.spec.url}
                            />
                        ) : (
                            detailQuery.data.spec.url
                        ),
                    }
                  : undefined,
          }
        : undefined;

    return (
        <GlobalDialog footer={false} onClose={onClose} open title="Webhook 详情" width={720}>
            {detailQuery.isPending ? <Skeleton animation="gradient" theme="paragraph" /> : null}
            {detailQuery.error ? (
                <Empty
                    action={
                        <Button onClick={() => void detailQuery.refetch()} variant="outline">
                            重试
                        </Button>
                    }
                    description={consoleErrorMessage(detailQuery.error)}
                    type="network-error"
                />
            ) : null}
            {detail ? <ObjectDetails emptyText="未填写" value={detail} /> : null}
        </GlobalDialog>
    );
}

function webhookPaginationConfig(pagination: ReturnType<typeof usePagination>, total: number): PaginationProps {
    return {
        current: pagination.page,
        onChange: ({ current, pageSize }) => {
            if (pageSize !== pagination.pageSize) {
                pagination.setPageSize(pageSize);
                return;
            }

            pagination.setPage(current);
        },
        pageSize: pagination.pageSize,
        showJumper: false,
        total,
        totalContent: `共 ${total} 条`,
    };
}

type WebhookEventsFieldProps = {
    onChange?: (value: string[]) => void;
    value?: string[];
};

function WebhookEventsField({ onChange, value }: WebhookEventsFieldProps) {
    const selected = value?.includes(WEBHOOK_EVENT_ALL) ? WEBHOOK_EVENT_VALUES : (value ?? []);
    const allSelected = allWebhookEventsSelected(selected);

    return (
        <Select
            filterable
            multiple
            onChange={(next) => {
                const events = Array.isArray(next)
                    ? next.filter((event): event is string => typeof event === "string")
                    : [];

                onChange?.(allWebhookEventsSelected(events) ? [WEBHOOK_EVENT_ALL] : events);
            }}
            options={WEBHOOK_EVENTS}
            placeholder="选择要订阅的事件"
            value={selected}
            valueDisplay={
                allSelected
                    ? () => (
                          <Tag closable onClose={() => onChange?.([])}>
                              全部事件
                          </Tag>
                      )
                    : undefined
            }
        />
    );
}

type WebhookEditorDialogProps = {
    deliveryType: WebhookDeliveryType;
    onClose: () => void;
    onSubmit: (values: WebhookFormValues) => void;
    pending: boolean;
    record?: WebhookRecord;
};

function WebhookEditorDialog({ deliveryType, onClose, onSubmit, pending, record }: WebhookEditorDialogProps) {
    const [form] = Form.useForm();
    const feishu = deliveryType === "FEISHU";
    const typeLabel = webhookDeliveryTypeLabel(deliveryType);
    const initialData: WebhookFormValues = {
        description: record?.spec?.description,
        enabled: record?.spec?.enabled ?? true,
        events: record?.spec?.events ?? [],
        maxAttempts: record?.spec?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
        name: record?.metadata.name ?? "",
        timeoutMillis: record?.spec?.timeoutMillis ?? DEFAULT_TIMEOUT_MILLIS,
        url: record?.spec?.url ?? "",
    };
    const close = () => {
        if (!pending) {
            onClose();
        }
    };
    const labelWithHint = (label: string, hint: string) => (
        <span className="inline-flex items-center gap-1">
            {label}
            <Tooltip content={hint} placement="top-left">
                <HelpCircleIcon />
            </Tooltip>
        </span>
    );

    return (
        <GlobalDialog
            footer={
                <IdentityDialogFooter
                    onCancel={close}
                    onSubmit={() => form.submit()}
                    pending={pending}
                    submitLabel="保存"
                />
            }
            onClose={close}
            open
            title={record ? `编辑${typeLabel} · ${record.metadata.name}` : `新建${typeLabel}`}
            width={880}
        >
            {feishu ? (
                <div className="mb-4 rounded-lg bg-[var(--td-bg-color-secondarycontainer)] px-4 py-3 text-xs text-[var(--td-text-color-secondary)]">
                    事件会以文本消息发送到飞书群。请先在飞书群添加自定义机器人并复制 Webhook 地址；这里只保存 Webhook
                    配置，不会创建飞书机器人。
                </div>
            ) : null}
            <Form
                form={form}
                initialData={initialData}
                labelAlign="right"
                labelWidth={120}
                onSubmit={({ validateResult }) => {
                    if (validateResult === true) {
                        onSubmit(form.getFieldsValue(true) as WebhookFormValues);
                    }
                }}
            >
                <Row gutter={[32, 24]}>
                    <Col span={6}>
                        <Form.FormItem
                            className="!mb-0"
                            label="Webhook 名称"
                            name="name"
                            rules={[{ message: "请输入名称。", required: true, whitespace: true }]}
                        >
                            <Input disabled={Boolean(record)} />
                        </Form.FormItem>
                    </Col>
                    <Col span={6}>
                        <Form.FormItem
                            className="!mb-0"
                            label={feishu ? "Webhook 地址" : "回调地址"}
                            name="url"
                            rules={
                                feishu
                                    ? [
                                          { message: "请输入 Webhook 地址。", required: true, whitespace: true },
                                          {
                                              message: "请输入标准飞书 Webhook 地址。",
                                              validator: isFeishuWebhookUrl,
                                          },
                                      ]
                                    : [
                                          { message: "请输入回调地址。", required: true, whitespace: true },
                                          { message: "请输入有效的 URL。", url: true },
                                      ]
                            }
                        >
                            <Input
                                placeholder={
                                    feishu
                                        ? "https://open.feishu.cn/open-apis/bot/v2/hook/..."
                                        : "https://example.com/webhook"
                                }
                            />
                        </Form.FormItem>
                    </Col>
                    <Col span={6}>
                        <Form.FormItem className="!mb-0" label={labelWithHint("订阅事件", EVENTS_HINT)} name="events">
                            <WebhookEventsField />
                        </Form.FormItem>
                    </Col>
                    <Col span={6}>
                        <Form.FormItem className="!mb-0" label="启用" name="enabled">
                            <Switch />
                        </Form.FormItem>
                    </Col>
                    <Col span={6}>
                        <Form.FormItem
                            className="!mb-0"
                            label="最大尝试次数"
                            name="maxAttempts"
                            rules={[{ message: "请输入正整数。", min: 1, number: true, required: true }]}
                        >
                            <InputNumber decimalPlaces={0} min={1} style={{ width: "100%" }} />
                        </Form.FormItem>
                    </Col>
                    <Col span={6}>
                        <Form.FormItem
                            className="!mb-0"
                            label={labelWithHint("超时", TIMEOUT_HINT)}
                            name="timeoutMillis"
                            rules={[{ message: "请输入毫秒数。", min: 1000, number: true, required: true }]}
                        >
                            <InputNumber
                                decimalPlaces={0}
                                min={1000}
                                step={1000}
                                style={{ width: "100%" }}
                                suffix="毫秒"
                            />
                        </Form.FormItem>
                    </Col>
                    <Col span={6}>
                        <Form.FormItem className="!mb-0" label="描述" name="description">
                            <Textarea autosize={{ maxRows: 4, minRows: 2 }} placeholder="用途说明" />
                        </Form.FormItem>
                    </Col>
                    <Col span={6}>
                        <Form.FormItem
                            className="!mb-0"
                            label={labelWithHint("签名密钥", feishu ? FEISHU_SECRET_HINT : SECRET_HINT)}
                            name="secret"
                        >
                            <Input
                                autocomplete="new-password"
                                placeholder={feishu ? "未开启签名校验可留空" : undefined}
                                type="password"
                            />
                        </Form.FormItem>
                    </Col>
                </Row>
            </Form>
        </GlobalDialog>
    );
}
