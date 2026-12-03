"use client";

import { useMemo, useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { SearchIcon } from "tdesign-icons-react";
import { Button, Input, Select, Switch, Tag, Tooltip } from "tdesign-react";
import type { TableProps } from "tdesign-react";

import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";

import { ConsoleTable } from "../../../components/console-table";
import { CopyableIdentifier } from "../../../components/copyable-identifier";
import { consoleErrorMessage } from "../../../composables/_errors";
import { formatCount } from "../../../composables/_format";
import { ModelEditDialog } from "../ai-models/components/model-edit-dialog";
import { invalidateAiRuntimeCaches } from "../composables/_ai-cache";
import { createAiModel, updateAiModel } from "../composables/_dans";
import {
    MODEL_MATRIX_MODALITY_OPTIONS,
    type ModelMatrixMetrics,
    type ModelMatrixRow,
    matrixModalityLabel,
    modelCreateInput,
} from "../composables/_model-matrix";
import { formatTokenLimit } from "../composables/_model-meta";
import { AI_MODELS_KEY } from "../composables/_query-keys";
import { ProviderMark } from "./provider-mark";

const STATUS_OPTIONS = [
    { label: "全部状态", value: "all" },
    { label: "已启用", value: "active" },
    { label: "已停用", value: "inactive" },
];

type ModelMatrixTableProps = {
    error?: unknown;
    loading: boolean;
    metrics: ModelMatrixMetrics;
    onChanged?: () => Promise<void> | void;
    onRetry: () => void;
    onShowRoutes?: (modelId: string) => void;
    rows: ModelMatrixRow[];
};

function matchesKeyword(row: ModelMatrixRow, keyword: string): boolean {
    if (!keyword) {
        return true;
    }

    return [row.displayName, row.logicalName, row.modelId, row.providerLabel, row.description].some((value) =>
        value?.toLowerCase().includes(keyword),
    );
}

function modalityTheme(modelType: string): "primary" | "success" | "warning" | "default" {
    if (modelType === "chat") {
        return "primary";
    }
    if (modelType === "video") {
        return "success";
    }
    if (modelType === "image") {
        return "warning";
    }

    return "default";
}

export function ModelMatrixTable({
    error,
    loading,
    metrics,
    onChanged,
    onRetry,
    onShowRoutes,
    rows,
}: ModelMatrixTableProps) {
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const [keyword, setKeyword] = useState("");
    const [modality, setModality] = useState("all");
    const [status, setStatus] = useState("all");
    const [pendingId, setPendingId] = useState<string>();
    const [editingRow, setEditingRow] = useState<ModelMatrixRow>();
    const normalizedKeyword = keyword.trim().toLowerCase();
    const filteredRows = useMemo(
        () =>
            rows.filter((row) => {
                if (modality !== "all" && row.modelType !== modality) {
                    return false;
                }
                if (status === "active" && !row.enabled) {
                    return false;
                }
                if (status === "inactive" && row.enabled) {
                    return false;
                }

                return matchesKeyword(row, normalizedKeyword);
            }),
        [modality, normalizedKeyword, rows, status],
    );
    const hasFilters = Boolean(keyword) || modality !== "all" || status !== "all";
    const clearFilters = () => {
        setKeyword("");
        setModality("all");
        setStatus("all");
    };

    const toggle = async (row: ModelMatrixRow, enabled: boolean | string) => {
        if (typeof enabled !== "boolean" || !row.toggleable || pendingId) {
            return;
        }
        setPendingId(row.id);
        try {
            if (row.persistedModel) {
                await updateAiModel(row.persistedModel.id, { status: enabled ? "active" : "disabled" });
            } else {
                await createAiModel(modelCreateInput(row, enabled ? "active" : "disabled"));
            }
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: AI_MODELS_KEY }),
                invalidateAiRuntimeCaches(queryClient),
            ]);
            await onChanged?.();
        } catch (toggleError) {
            prompt.error({ content: consoleErrorMessage(toggleError, "模型状态更新失败。") });
        } finally {
            setPendingId(undefined);
        }
    };

    const columns: TableProps<ModelMatrixRow>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 items-start gap-3">
                    <ProviderMark provider={row.provider} size="small" />
                    <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="min-w-0 font-medium break-words">{row.displayName}</span>
                            {row.persistedModel ? null : (
                                <Tag size="small" theme="primary" variant="light">
                                    官方目录
                                </Tag>
                            )}
                            {row.adaptationStatus === "PLACEHOLDER" ? (
                                <Tag size="small" variant="outline">
                                    占位
                                </Tag>
                            ) : null}
                            {row.adaptationStatus === "RETIRED" ? (
                                <Tag size="small" variant="outline">
                                    已退役
                                </Tag>
                            ) : null}
                        </div>
                        <CopyableIdentifier
                            className="max-w-full text-[var(--td-text-color-secondary)]"
                            display={
                                <span className="min-w-0 break-words" title={row.logicalName}>
                                    {row.logicalName}
                                </span>
                            }
                            quiet
                            value={row.logicalName}
                        />
                        {row.description ? (
                            <span className="line-clamp-1 text-xs text-[var(--td-text-color-placeholder)]">
                                {row.description}
                            </span>
                        ) : null}
                    </div>
                </div>
            ),
            colKey: "displayName",
            title: "模型名称",
        },
        {
            cell: ({ row }) => (
                <div className="flex flex-col gap-1">
                    <Tag theme={modalityTheme(row.modelType)} variant="light">
                        {matrixModalityLabel(row.modelType)}
                    </Tag>
                    <span className="text-xs text-[var(--td-text-color-placeholder)]">
                        {formatTokenLimit(row.contextWindow)}
                    </span>
                </div>
            ),
            colKey: "modelType",
            title: "模态",
            width: 120,
        },
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-sm">{row.providerLabel}</span>
                    {row.availableRouteCount > 0 ? (
                        <span className="text-xs text-[var(--td-text-color-secondary)]">
                            {row.routeProviders.join(" / ") || row.providerLabel} ·{" "}
                            {formatCount(row.availableRouteCount)} 条可用
                        </span>
                    ) : (
                        <Tag size="small" variant="outline">
                            未配置可用路由
                        </Tag>
                    )}
                </div>
            ),
            colKey: "routes",
            title: "渠道路由",
        },
        {
            cell: ({ row }) => (
                <Tooltip content={row.toggleable ? "" : "官方目录标记为占位或退役，不能启用"}>
                    <Switch
                        aria-label={`${row.displayName} 启用状态`}
                        disabled={!row.toggleable}
                        loading={pendingId === row.id}
                        onChange={(value) => void toggle(row, value)}
                        size="small"
                        value={row.enabled}
                    />
                </Tooltip>
            ),
            colKey: "enabled",
            title: "状态",
            width: 100,
        },
        {
            align: "right",
            cell: ({ row }) => (
                <div className="flex items-center justify-end gap-1">
                    {onShowRoutes && row.availableRouteCount > 0 ? (
                        <Button
                            onClick={() => onShowRoutes(row.persistedModel?.id ?? row.id)}
                            size="small"
                            variant="text"
                        >
                            路由
                        </Button>
                    ) : null}
                    <Button onClick={() => setEditingRow(row)} size="small" variant="text">
                        编辑
                    </Button>
                </div>
            ),
            colKey: "action",
            title: "操作",
            width: 150,
        },
    ];

    return (
        <>
            <ConsoleTable
                columns={columns}
                data={filteredRows}
                error={error}
                loading={loading}
                onRetry={onRetry}
                rowKey="id"
                tableProps={{ hover: true }}
                title={
                    <span className="flex flex-wrap items-center gap-2">
                        模型矩阵
                        <Tag size="small" variant="light">
                            {formatCount(filteredRows.length)} / {formatCount(rows.length)}
                        </Tag>
                        <Tag size="small" variant="light">
                            已启用 {formatCount(metrics.enabled)}
                        </Tag>
                        <Tag size="small" variant="light">
                            渠道路由 {formatCount(metrics.routes)}
                        </Tag>
                        <Tag size="small" variant="light">
                            默认路由 {metrics.defaultsConfigured ? formatCount(metrics.defaultRoutes) : "未配置"}
                        </Tag>
                    </span>
                }
                toolbar={
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <div className="w-full min-w-0 sm:w-[300px]">
                                <Input
                                    clearable
                                    onChange={(value) => setKeyword(value)}
                                    placeholder="搜索模型名称、逻辑名或服务商"
                                    prefixIcon={<SearchIcon />}
                                    value={keyword}
                                />
                            </div>
                            <div className="w-full min-w-0 sm:w-[160px]">
                                <Select
                                    onChange={(value) => setModality(String(value))}
                                    options={MODEL_MATRIX_MODALITY_OPTIONS}
                                    value={modality}
                                />
                            </div>
                            <div className="w-full min-w-0 sm:w-[150px]">
                                <Select
                                    onChange={(value) => setStatus(String(value))}
                                    options={STATUS_OPTIONS}
                                    value={status}
                                />
                            </div>
                            {hasFilters ? (
                                <Button onClick={clearFilters} size="small" variant="text">
                                    清除筛选
                                </Button>
                            ) : null}
                        </div>
                        <span className="shrink-0 text-xs text-[var(--td-text-color-secondary)]">
                            仅展示已启用且存在可用渠道路由的模型；停用模型、服务商或路由后会自动从列表消失。
                        </span>
                    </div>
                }
            />
            {editingRow ? (
                <ModelEditDialog
                    key={editingRow.id}
                    onClose={() => setEditingRow(undefined)}
                    onSaved={() => {
                        void queryClient.invalidateQueries({ queryKey: AI_MODELS_KEY });
                        void invalidateAiRuntimeCaches(queryClient);
                        void onChanged?.();
                    }}
                    row={editingRow}
                />
            ) : null}
        </>
    );
}
