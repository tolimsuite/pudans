"use client";

import { useMemo, useState } from "react";

import {
    AddIcon,
    AudioIcon,
    ChartBubbleIcon,
    ChatIcon,
    DataBaseIcon,
    ImageIcon,
    MoreIcon,
    RefreshIcon,
    SearchIcon,
    VideoIcon,
} from "tdesign-icons-react";
import { Button, Dropdown, Input, Switch, Tag, Tooltip } from "tdesign-react";
import type { TableProps } from "tdesign-react";

import { confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";

import { ConsoleTable } from "../../../../components/console-table";
import { CopyableIdentifier } from "../../../../components/copyable-identifier";
import { consoleErrorMessage } from "../../../../composables/_errors";
import { formatCount } from "../../../../composables/_format";
import { ProviderMark } from "../../components/provider-mark";
import type {
    AiChannel,
    AiChannelModel,
    AiModel,
    AiProviderDescriptor,
    AiProviderModelDescriptor,
} from "../../composables/_dans";
import {
    MODEL_TABS,
    MODEL_TYPE_LABELS,
    type ModelTab,
    modelAdaptationStatus,
    modelSource,
    modelTypeOf,
} from "../../composables/_model-meta";
import { useOfficialModels } from "../../composables/_official-models";

type ChannelModelRow = {
    catalog?: AiProviderModelDescriptor;
    displayName: string;
    enabled: boolean;
    id: string;
    model?: AiModel;
    modelType: string;
    route?: AiChannelModel;
};

export type ChannelModelToggleTarget = {
    catalog?: AiProviderModelDescriptor;
    displayName: string;
    id: string;
    model?: AiModel;
    route?: AiChannelModel;
};

export type ChannelModelToggleResult = {
    changed: number;
    failures: { id: string; message: string; name: string }[];
};

export type ChannelModelDeleteTarget = {
    displayName: string;
    id: string;
    route: AiChannelModel;
};

export type ChannelModelDeleteResult = {
    deletedIds: string[];
    failures: { id: string; message: string; name: string }[];
};

type ChannelModelsProps = {
    catalogModels: AiProviderModelDescriptor[];
    channel?: AiChannel;
    descriptor: AiProviderDescriptor;
    error?: unknown;
    fetching: boolean;
    loading: boolean;
    models: AiModel[];
    onAddCustom: () => void;
    onConfigure: (payload: { catalog?: AiProviderModelDescriptor; model?: AiModel; route?: AiChannelModel }) => void;
    onDeleteRoutes: (targets: ChannelModelDeleteTarget[]) => Promise<ChannelModelDeleteResult>;
    onFetch: () => Promise<void>;
    onRefresh: () => Promise<void>;
    onSetEnabled: (targets: ChannelModelToggleTarget[], enabled: boolean) => Promise<ChannelModelToggleResult>;
    routes: AiChannelModel[];
};

const TAB_ICONS = {
    all: DataBaseIcon,
    chat: ChatIcon,
    image: ImageIcon,
    video: VideoIcon,
    audio: AudioIcon,
    embedding: ChartBubbleIcon,
} as const;

function normalized(value?: string): string {
    return value?.trim().toLowerCase() ?? "";
}

function visibleForProvider(
    provider: string,
    row: ChannelModelRow,
    isOfficial: (provider?: string, modelKey?: string) => boolean,
): boolean {
    const modelKey = row.route?.upstreamModelKey ?? row.catalog?.modelId ?? row.model?.logicalName?.split("/").pop();

    return isOfficial(provider, modelKey);
}

function matchesCatalog(model: AiModel, catalog: AiProviderModelDescriptor): boolean {
    const logicalName = normalized(model.logicalName);
    const modelId = normalized(catalog.modelId);

    return logicalName.endsWith(`/${modelId}`) || logicalName === modelId;
}

function catalogAliases(catalog?: AiProviderModelDescriptor): string[] {
    const value = catalog?.catalog?.aliases;

    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function rowModelType(row: ChannelModelRow): string {
    if (row.modelType && row.modelType !== "unknown") {
        return row.modelType;
    }

    return modelTypeOf(row.model);
}

function adaptationStatusOf(row: Pick<ChannelModelRow, "catalog" | "model">): string | undefined {
    const catalogStatus = row.catalog?.adaptationStatus?.trim();
    if (catalogStatus) {
        return catalogStatus.toUpperCase();
    }

    return modelAdaptationStatus(row.model)?.toUpperCase();
}

function catalogToggleable(row: ChannelModelRow): boolean {
    const status = adaptationStatusOf(row);

    return status !== "PLACEHOLDER" && status !== "RETIRED";
}

function modelActive(row: ChannelModelRow): boolean {
    return !row.model || row.model.status === "active";
}

function matchesKeyword(row: ChannelModelRow, keyword: string): boolean {
    if (!keyword) {
        return true;
    }

    return [
        row.displayName,
        row.model?.logicalName,
        row.catalog?.modelId,
        row.route?.upstreamModelKey,
        row.catalog?.description,
    ].some((value) => normalized(value).includes(keyword));
}

function toggleTarget(row: ChannelModelRow): ChannelModelToggleTarget {
    return {
        catalog: row.catalog,
        displayName: row.displayName,
        id: row.id,
        model: row.model,
        route: row.route,
    };
}

function deleteTarget(row: ChannelModelRow): ChannelModelDeleteTarget | undefined {
    if (!row.route) {
        return undefined;
    }

    return {
        displayName: row.displayName,
        id: row.id,
        route: row.route,
    };
}

export function ChannelModels({
    catalogModels,
    channel,
    descriptor,
    error,
    fetching,
    loading,
    models,
    onAddCustom,
    onConfigure,
    onDeleteRoutes,
    onFetch,
    onRefresh,
    onSetEnabled,
    routes,
}: ChannelModelsProps) {
    const prompt = useMessagePrompt();
    const { isOfficial } = useOfficialModels();
    const [tab, setTab] = useState<ModelTab>("all");
    const [search, setSearch] = useState("");
    const [refreshing, setRefreshing] = useState(false);
    const [pendingId, setPendingId] = useState<string>();
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [bulkAction, setBulkAction] = useState<boolean>();
    const [bulkRemoving, setBulkRemoving] = useState(false);
    const [removingId, setRemovingId] = useState<string>();
    const [showUnavailable, setShowUnavailable] = useState(false);
    const modelById = useMemo(() => new Map(models.map((model) => [model.id, model])), [models]);
    const providerCatalogModels = useMemo(
        () => catalogModels.filter((model) => normalized(model.provider) === normalized(descriptor.provider)),
        [catalogModels, descriptor.provider],
    );
    const rows = useMemo<ChannelModelRow[]>(() => {
        const catalogById = new Map<string, AiProviderModelDescriptor>();
        for (const model of providerCatalogModels) {
            catalogById.set(normalized(model.modelId), model);
            for (const alias of catalogAliases(model)) {
                catalogById.set(normalized(alias), model);
            }
        }
        const matchedCatalog = new Set<string>();
        const routeRows = routes.map((route) => {
            const model = route.modelId ? modelById.get(route.modelId) : undefined;
            const catalog = catalogById.get(normalized(route.upstreamModelKey));
            if (catalog) {
                matchedCatalog.add(normalized(catalog.modelId));
            }
            const modelType =
                model && modelTypeOf(model) !== "unknown" ? modelTypeOf(model) : (catalog?.modelType ?? "unknown");

            return {
                catalog,
                displayName:
                    catalog?.displayName?.trim() ||
                    model?.displayName?.trim() ||
                    model?.logicalName ||
                    route.upstreamModelKey ||
                    "未命名模型",
                enabled: Boolean(route.enabled),
                id: route.id,
                model,
                modelType,
                route,
            };
        });
        const catalogRows = providerCatalogModels
            .filter((catalog) => !matchedCatalog.has(normalized(catalog.modelId)))
            .map((catalog) => {
                const model = models.find(
                    (candidate) =>
                        normalized(candidate.logicalName?.split("/")[0]) === normalized(descriptor.provider) &&
                        matchesCatalog(candidate, catalog),
                );

                return {
                    catalog,
                    displayName: catalog.displayName?.trim() || model?.displayName?.trim() || catalog.modelId,
                    enabled: model ? model.status === "active" : false,
                    id: `catalog:${catalog.provider}:${catalog.modelId}`,
                    model,
                    modelType: catalog.modelType ?? modelTypeOf(model),
                };
            });

        return [...routeRows, ...catalogRows];
    }, [descriptor.provider, modelById, models, providerCatalogModels, routes]);
    const providerRows = useMemo(
        () => rows.filter((row) => visibleForProvider(descriptor.provider, row, isOfficial)),
        [descriptor.provider, isOfficial, rows],
    );
    const unavailableRows = useMemo(
        () => providerRows.filter((row) => !modelActive(row) || !catalogToggleable(row)),
        [providerRows],
    );
    const visibleRows = useMemo(
        () =>
            showUnavailable ? providerRows : providerRows.filter((row) => modelActive(row) && catalogToggleable(row)),
        [providerRows, showUnavailable],
    );
    const counts = useMemo(
        () =>
            Object.fromEntries(
                MODEL_TABS.map((item) => [
                    item.value,
                    item.value === "all"
                        ? visibleRows.length
                        : visibleRows.filter((row) => rowModelType(row) === item.value).length,
                ]),
            ) as Record<ModelTab, number>,
        [visibleRows],
    );
    const visibleTabs = useMemo(() => {
        const declared = new Set((descriptor.modelTypes ?? []).filter(Boolean));
        return MODEL_TABS.filter((item) => item.value === "all" || counts[item.value] > 0 || declared.has(item.value));
    }, [counts, descriptor.modelTypes]);
    const activeTab = visibleTabs.some((item) => item.value === tab) ? tab : "all";
    const normalizedSearch = normalized(search);
    const filteredRows = useMemo(
        () =>
            visibleRows.filter(
                (row) =>
                    (activeTab === "all" || rowModelType(row) === activeTab) && matchesKeyword(row, normalizedSearch),
            ),
        [activeTab, normalizedSearch, visibleRows],
    );
    const unavailable = !channel;
    const bulkPending = bulkAction !== undefined;
    const actionPending = bulkPending || bulkRemoving || removingId !== undefined;
    const selectedRows = useMemo(
        () => filteredRows.filter((row) => selectedIds.includes(row.id)),
        [filteredRows, selectedIds],
    );
    const selectableRows = useMemo(
        () => filteredRows.filter((row) => !unavailable && (row.route ? true : catalogToggleable(row))),
        [filteredRows, unavailable],
    );
    const selectedRouteTargets = useMemo(
        () =>
            selectedRows.flatMap((row) =>
                row.route ? [{ displayName: row.displayName, id: row.id, route: row.route }] : [],
            ),
        [selectedRows],
    );
    const staleRouteTargets = useMemo(
        () =>
            providerRows.flatMap((row) =>
                row.route && !catalogToggleable(row)
                    ? [{ displayName: row.displayName, id: row.id, route: row.route }]
                    : [],
            ),
        [providerRows],
    );
    const allSelectableSelected =
        selectableRows.length > 0 && selectableRows.every((row) => selectedIds.includes(row.id));

    const applyTab = (nextTab: ModelTab) => {
        setTab(nextTab);
        setSelectedIds([]);
    };

    const applySearch = (value: string) => {
        setSearch(value);
        setSelectedIds([]);
    };

    const toggleUnavailable = () => {
        setShowUnavailable((current) => !current);
        setSelectedIds([]);
    };

    const toggleSelectAll = () => {
        setSelectedIds(allSelectableSelected ? [] : selectableRows.map((row) => row.id));
    };

    const bulkSetEnabled = async (targets: ChannelModelRow[], enabled: boolean) => {
        setBulkAction(enabled);
        try {
            const result = await onSetEnabled(targets.map(toggleTarget), enabled);
            const actionLabel = enabled ? "启用" : "停用";

            if (result.failures.length > 0) {
                const failedIds = new Set(result.failures.map((failure) => failure.id));
                setSelectedIds((current) => current.filter((id) => failedIds.has(id)));
                prompt.warning({
                    content: (
                        <div className="grid gap-1">
                            {result.failures.slice(0, 8).map((failure) => (
                                <div key={failure.id}>
                                    {failure.name}：{failure.message}
                                </div>
                            ))}
                            {result.failures.length > 8 ? (
                                <div>另有 {result.failures.length - 8} 个模型处理失败。</div>
                            ) : null}
                        </div>
                    ),
                    duration: 8000,
                    title: `已${actionLabel} ${result.changed} 个模型，${result.failures.length} 个失败`,
                });
                return;
            }

            setSelectedIds([]);
            if (result.changed === 0) {
                prompt.info({ content: "所选模型已是目标状态。" });
                return;
            }

            prompt.success({ content: `已${actionLabel} ${result.changed} 个模型。` });
        } catch (bulkError) {
            prompt.error({ content: consoleErrorMessage(bulkError, "批量更新模型状态失败。") });
        } finally {
            setBulkAction(undefined);
        }
    };

    const confirmBulkStatus = (enabled: boolean) => {
        if (unavailable || actionPending || selectedRows.length === 0) {
            return;
        }
        const targets = selectedRows.filter((row) => row.enabled !== enabled && catalogToggleable(row));
        const skipped = selectedRows.length - targets.length;
        if (targets.length === 0) {
            prompt.info({ content: "所选模型已处于目标状态或不可切换。" });
            return;
        }

        confirmGlobalDialog({
            cancelText: "取消",
            confirmText: enabled ? "批量启用" : "批量停用",
            content: `将会${enabled ? "启用" : "停用"} ${targets.length} 个模型${
                skipped > 0 ? `，${skipped} 个会自动跳过` : ""
            }。`,
            danger: !enabled,
            onConfirm: () => void bulkSetEnabled(targets, enabled),
            title: enabled ? "批量启用模型" : "批量停用模型",
        });
    };

    const applyDeleteResult = (result: ChannelModelDeleteResult) => {
        if (result.failures.length > 0) {
            const failedIds = new Set(result.failures.map((failure) => failure.id));
            setSelectedIds((current) => current.filter((id) => failedIds.has(id)));
            prompt.warning({
                content: (
                    <div className="grid gap-1">
                        {result.failures.slice(0, 8).map((failure) => (
                            <div key={failure.id}>
                                {failure.name}：{failure.message}
                            </div>
                        ))}
                        {result.failures.length > 8 ? (
                            <div>另有 {result.failures.length - 8} 条路由移除失败。</div>
                        ) : null}
                    </div>
                ),
                duration: 8000,
                title: `已移除 ${result.deletedIds.length} 条路由，${result.failures.length} 条失败`,
            });
            return;
        }

        setSelectedIds([]);
        prompt.success({ content: `已移除 ${result.deletedIds.length} 条模型路由。` });
    };

    const removeRoutes = async (targets: ChannelModelDeleteTarget[], rowId?: string) => {
        if (targets.length === 0) {
            return;
        }
        if (rowId) {
            setRemovingId(rowId);
        } else {
            setBulkRemoving(true);
        }
        try {
            applyDeleteResult(await onDeleteRoutes(targets));
        } catch (deleteError) {
            prompt.error({ content: consoleErrorMessage(deleteError, "移除模型路由失败。") });
        } finally {
            if (rowId) {
                setRemovingId(undefined);
            } else {
                setBulkRemoving(false);
            }
        }
    };

    const confirmRemoveRoute = (row: ChannelModelRow) => {
        const target = deleteTarget(row);
        if (!target || unavailable || actionPending) {
            return;
        }

        confirmGlobalDialog({
            cancelText: "取消",
            confirmText: "移除路由",
            content: (
                <div className="grid gap-2">
                    <p className="m-0">
                        将从「{descriptor.displayName}」移除模型「{row.displayName}」的渠道路由。
                    </p>
                    <p className="m-0 text-xs text-[var(--td-text-color-secondary)]">
                        只删除当前工作区的渠道路由，不会删除官方模型目录；移除后模型广场不再展示该模型。
                    </p>
                </div>
            ),
            danger: true,
            onConfirm: () => void removeRoutes([target], row.id),
            title: "移除模型路由",
        });
    };

    const confirmBulkRemove = () => {
        if (unavailable || actionPending || selectedRouteTargets.length === 0) {
            return;
        }
        const skipped = selectedRows.length - selectedRouteTargets.length;

        confirmGlobalDialog({
            cancelText: "取消",
            confirmText: "批量移除",
            content: (
                <div className="grid gap-2">
                    <p className="m-0">
                        将从当前服务商移除 {selectedRouteTargets.length} 条模型路由
                        {skipped > 0 ? `，${skipped} 个无渠道路由的模型会跳过` : ""}。
                    </p>
                    <p className="m-0 text-xs text-[var(--td-text-color-secondary)]">
                        只删除当前工作区的渠道路由，不会删除官方模型目录；移除后模型广场不再展示这些模型。
                    </p>
                </div>
            ),
            danger: true,
            onConfirm: () => void removeRoutes(selectedRouteTargets),
            title: "批量移除模型路由",
        });
    };

    const confirmCleanupUnavailable = () => {
        if (unavailable || actionPending || staleRouteTargets.length === 0) {
            return;
        }

        confirmGlobalDialog({
            cancelText: "取消",
            confirmText: "清理路由",
            content: (
                <div className="grid gap-2">
                    <p className="m-0">将移除 {staleRouteTargets.length} 条退役或占位模型的渠道路由。</p>
                    <p className="m-0 text-xs text-[var(--td-text-color-secondary)]">
                        只删除当前工作区的渠道路由，不会删除官方模型目录；清理后模型广场不再展示这些模型。
                    </p>
                </div>
            ),
            danger: true,
            onConfirm: () => void removeRoutes(staleRouteTargets),
            title: "清理退役或占位路由",
        });
    };

    const fetchModels = async () => {
        try {
            await onFetch();
        } catch (fetchError) {
            prompt.error({ content: consoleErrorMessage(fetchError, "获取模型列表失败。") });
        }
    };

    const refresh = async () => {
        setRefreshing(true);
        try {
            await onRefresh();
        } catch (refreshError) {
            prompt.error({ content: consoleErrorMessage(refreshError, "刷新模型列表失败。") });
        } finally {
            setRefreshing(false);
        }
    };

    const toggle = async (row: ChannelModelRow, value: boolean | string) => {
        if (typeof value !== "boolean" || unavailable || pendingId || actionPending) {
            return;
        }
        if (value && !catalogToggleable(row)) {
            prompt.warning({ content: "官方目录标记为占位或退役，不能启用。" });
            return;
        }
        setPendingId(row.id);
        try {
            const result = await onSetEnabled([toggleTarget(row)], value);
            const failure = result.failures[0];
            if (failure) {
                prompt.error({ content: `${failure.name}：${failure.message}` });
            }
        } catch (toggleError) {
            prompt.error({ content: consoleErrorMessage(toggleError, "模型状态更新失败。") });
        } finally {
            setPendingId(undefined);
        }
    };

    const columns: TableProps<ChannelModelRow>["columns"] = [
        {
            colKey: "row-select",
            disabled: ({ row }) => unavailable || actionPending || (!row.route && !catalogToggleable(row)),
            type: "multiple",
            width: 40,
        },
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 items-start gap-3">
                    <ProviderMark logoUrl={descriptor.logoUrl} provider={descriptor.provider} size="small" />
                    <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="min-w-0 font-medium break-words">{row.displayName}</span>
                            {row.model ? null : (
                                <Tag size="small" theme="primary" variant="light">
                                    官方目录
                                </Tag>
                            )}
                            {!row.route && row.catalog?.enabled ? (
                                <Tag size="small" theme="success" variant="light">
                                    官方可用
                                </Tag>
                            ) : null}
                            {adaptationStatusOf(row) === "PLACEHOLDER" ? (
                                <Tag size="small" variant="outline">
                                    占位
                                </Tag>
                            ) : null}
                            {adaptationStatusOf(row) === "RETIRED" ? (
                                <Tag size="small" variant="outline">
                                    已退役
                                </Tag>
                            ) : null}
                        </div>
                        <CopyableIdentifier
                            className="max-w-full text-[var(--td-text-color-secondary)]"
                            display={
                                <span
                                    className="min-w-0 truncate"
                                    title={row.route?.upstreamModelKey ?? row.catalog?.modelId}
                                >
                                    {row.route?.upstreamModelKey ?? row.catalog?.modelId ?? row.model?.logicalName}
                                </span>
                            }
                            quiet
                            value={
                                row.route?.upstreamModelKey ?? row.catalog?.modelId ?? row.model?.logicalName ?? row.id
                            }
                        />
                        {row.catalog?.description ? (
                            <span className="line-clamp-1 text-xs text-[var(--td-text-color-placeholder)]">
                                {row.catalog.description}
                            </span>
                        ) : null}
                    </div>
                </div>
            ),
            colKey: "displayName",
            title: "模型名称",
        },
        {
            cell: ({ row }) => <Tag variant="light">{MODEL_TYPE_LABELS[rowModelType(row)] ?? rowModelType(row)}</Tag>,
            colKey: "modelType",
            title: "模态",
            width: 90,
        },
        {
            cell: ({ row }) => (
                <Tooltip
                    content={
                        unavailable
                            ? "请先保存渠道配置"
                            : catalogToggleable(row)
                              ? ""
                              : "官方目录标记为占位或退役，不能启用"
                    }
                >
                    <Switch
                        aria-label={`${row.displayName} 启用状态`}
                        disabled={unavailable || actionPending || !catalogToggleable(row)}
                        loading={pendingId === row.id}
                        onChange={(value) => void toggle(row, value)}
                        size="small"
                        value={row.enabled}
                    />
                </Tooltip>
            ),
            colKey: "enabled",
            title: "状态",
            width: 80,
        },
        {
            align: "right",
            cell: ({ row }) => (
                <div className="flex items-center justify-end gap-1">
                    <Tooltip
                        content={
                            unavailable
                                ? "请先保存渠道配置"
                                : row.model && modelSource(row.model) !== "manual"
                                  ? "上游同步的模型参数只读"
                                  : "配置模型参数"
                        }
                    >
                        <Button
                            aria-label={`${row.model && modelSource(row.model) !== "manual" ? "查看" : "配置"} ${row.displayName} 参数`}
                            disabled={unavailable || actionPending}
                            onClick={() => onConfigure({ catalog: row.catalog, model: row.model, route: row.route })}
                            size="small"
                            variant="text"
                        >
                            {row.model && modelSource(row.model) !== "manual" ? "查看参数" : "配置参数"}
                        </Button>
                    </Tooltip>
                    {row.route ? (
                        <Tooltip content={unavailable ? "请先保存渠道配置" : "移除当前服务商的这条渠道路由"}>
                            <Button
                                aria-label={`移除 ${row.displayName} 的渠道路由`}
                                disabled={unavailable || actionPending}
                                loading={removingId === row.id}
                                onClick={() => confirmRemoveRoute(row)}
                                size="small"
                                theme="danger"
                                variant="text"
                            >
                                移除
                            </Button>
                        </Tooltip>
                    ) : null}
                </div>
            ),
            colKey: "action",
            title: "操作",
            width: 150,
        },
    ];

    return (
        <section className="flex min-w-0 flex-col border-t border-[var(--td-border-level-1-color)] p-4 lg:p-6">
            <ConsoleTable
                cardless
                columns={columns}
                data={filteredRows}
                error={error}
                loading={loading}
                onRetry={() => void refresh()}
                rowKey="id"
                tableProps={{
                    hover: true,
                    onSelectChange: (keys) => setSelectedIds(keys.map(String)),
                    selectedRowKeys: selectedIds,
                    size: "small",
                }}
                title={
                    <span className="flex flex-wrap items-center gap-2">
                        模型列表
                        <Tag size="small" variant="light">
                            {formatCount(filteredRows.length)} / {formatCount(visibleRows.length)}
                        </Tag>
                        {unavailableRows.length > 0 ? (
                            <Button onClick={toggleUnavailable} size="small" variant="text">
                                {showUnavailable
                                    ? "隐藏停用/退役/占位"
                                    : `显示停用/退役/占位 (${formatCount(unavailableRows.length)})`}
                            </Button>
                        ) : null}
                    </span>
                }
                toolbar={
                    <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="w-full min-w-0 sm:w-[220px]">
                                <Input
                                    clearable
                                    onChange={applySearch}
                                    placeholder="搜索模型..."
                                    prefixIcon={<SearchIcon />}
                                    size="small"
                                    value={search}
                                />
                            </div>
                            <Button
                                disabled={unavailable}
                                icon={<RefreshIcon />}
                                loading={fetching}
                                onClick={() => void fetchModels()}
                                size="small"
                                variant="outline"
                            >
                                获取模型列表
                            </Button>
                            <Tooltip content={unavailable ? "请先保存渠道配置" : "创建自定义模型"}>
                                <Button
                                    aria-label="创建自定义模型"
                                    disabled={unavailable}
                                    icon={<AddIcon />}
                                    onClick={onAddCustom}
                                    shape="square"
                                    size="small"
                                    variant="outline"
                                />
                            </Tooltip>
                            <Dropdown
                                maxColumnWidth={240}
                                onClick={(item) => {
                                    const value = String(item.value);
                                    if (value === "refresh") {
                                        void refresh();
                                    } else if (value === "toggle-unavailable") {
                                        toggleUnavailable();
                                    } else if (value === "cleanup-unavailable") {
                                        confirmCleanupUnavailable();
                                    } else if (value === "docs" && descriptor.documentationUrl) {
                                        window.open(descriptor.documentationUrl, "_blank", "noopener,noreferrer");
                                    }
                                }}
                                options={[
                                    { content: "刷新列表", value: "refresh" },
                                    {
                                        content: showUnavailable
                                            ? "隐藏停用/退役/占位模型"
                                            : `显示停用/退役/占位模型 (${formatCount(unavailableRows.length)})`,
                                        disabled: unavailableRows.length === 0,
                                        divider: true,
                                        value: "toggle-unavailable",
                                    },
                                    {
                                        content: `清理退役/占位路由 (${formatCount(staleRouteTargets.length)})`,
                                        disabled: unavailable || actionPending || staleRouteTargets.length === 0,
                                        value: "cleanup-unavailable",
                                    },
                                    ...(descriptor.documentationUrl
                                        ? [{ content: "打开服务商文档", divider: true, value: "docs" }]
                                        : []),
                                ]}
                                popupProps={{
                                    overlayStyle: { minWidth: "220px", whiteSpace: "nowrap" },
                                }}
                                trigger="click"
                            >
                                <Button
                                    aria-label="模型列表操作"
                                    icon={<MoreIcon />}
                                    shape="square"
                                    size="small"
                                    variant="text"
                                />
                            </Dropdown>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {visibleTabs.map((item) => {
                                const Icon = TAB_ICONS[item.value];
                                const active = activeTab === item.value;
                                return (
                                    <Button
                                        key={item.value}
                                        theme={active ? "primary" : "default"}
                                        variant={active ? "base" : "text"}
                                        size="small"
                                        onClick={() => applyTab(item.value)}
                                    >
                                        <span className="inline-flex items-center gap-1.5">
                                            <Icon size="14px" />
                                            {item.label} ({counts[item.value]})
                                        </span>
                                    </Button>
                                );
                            })}
                            <span className="mx-1 h-4 w-px bg-[var(--td-border-level-1-color)]" />
                            <Button
                                disabled={unavailable || actionPending || selectableRows.length === 0}
                                onClick={toggleSelectAll}
                                size="small"
                                variant="text"
                            >
                                {allSelectableSelected ? "取消全选" : "全选当前列表"}
                            </Button>
                            <Button
                                disabled={unavailable || actionPending || selectedRows.length === 0}
                                loading={bulkAction === true}
                                onClick={() => confirmBulkStatus(true)}
                                size="small"
                                variant="outline"
                            >
                                批量启用
                            </Button>
                            <Button
                                disabled={unavailable || actionPending || selectedRows.length === 0}
                                loading={bulkAction === false}
                                onClick={() => confirmBulkStatus(false)}
                                size="small"
                                variant="outline"
                            >
                                批量停用
                            </Button>
                            <Button
                                disabled={unavailable || actionPending || selectedRouteTargets.length === 0}
                                loading={bulkRemoving}
                                onClick={confirmBulkRemove}
                                size="small"
                                theme="danger"
                                variant="outline"
                            >
                                批量移除路由
                            </Button>
                            {refreshing ? (
                                <span className="text-xs text-[var(--td-text-color-placeholder)]">刷新中…</span>
                            ) : null}
                        </div>
                    </div>
                }
            />
        </section>
    );
}
