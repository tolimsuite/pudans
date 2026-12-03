"use client";

import { useMemo, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { ChartBubbleIcon, RefreshIcon, SearchIcon } from "tdesign-icons-react";
import { Alert, Button, Card, Input, Skeleton, Tag } from "tdesign-react";
import type { TableProps } from "tdesign-react";

import { ConsoleTable } from "../../../../components/console-table";
import { CopyableIdentifier } from "../../../../components/copyable-identifier";
import { consoleErrorMessage } from "../../../../composables/_errors";
import { formatCount } from "../../../../composables/_format";
import { DansPage } from "../../components/page";
import {
    type AiCapability,
    type AiCatalogModel,
    listAiCapabilities,
    listAiCatalogModels,
} from "../../composables/_dans";
import { capabilityLabel, formatTokenLimit } from "../../composables/_model-meta";
import { AI_CAPABILITIES_KEY, AI_CATALOG_MODELS_KEY } from "../../composables/_query-keys";

// 普通用户模型目录只展示可用模型与能力，不暴露渠道与密钥信息。
export function UserModelCatalog() {
    const [keyword, setKeyword] = useState("");
    const modelsQuery = useQuery({
        queryFn: listAiCatalogModels,
        queryKey: AI_CATALOG_MODELS_KEY,
    });
    const capabilitiesQuery = useQuery({
        queryFn: listAiCapabilities,
        queryKey: AI_CAPABILITIES_KEY,
    });
    const models = useMemo(() => modelsQuery.data ?? [], [modelsQuery.data]);
    const capabilities = useMemo(() => capabilitiesQuery.data ?? [], [capabilitiesQuery.data]);
    const capabilityLabels = useMemo(
        () =>
            new Map(
                capabilities.map((capability: AiCapability) => [
                    capability.key,
                    capability.label?.trim() || capabilityLabel(capability.key),
                ]),
            ),
        [capabilities],
    );
    const normalizedKeyword = keyword.trim().toLowerCase();
    const filteredModels = useMemo(
        () =>
            models.filter((model) => {
                if (!normalizedKeyword) {
                    return true;
                }

                return [model.displayName, model.logicalName, model.description, ...(model.capabilities ?? [])].some(
                    (value) => value?.toLowerCase().includes(normalizedKeyword),
                );
            }),
        [models, normalizedKeyword],
    );
    const reasoningCount = models.filter((model) => model.supportsReasoning).length;
    const capabilityCount = new Set(models.flatMap((model) => model.capabilities ?? [])).size;
    const columns: TableProps<AiCatalogModel>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="min-w-0 font-medium break-words">
                        {row.displayName?.trim() || row.logicalName?.trim() || row.id}
                    </span>
                    {row.logicalName ? (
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
                    ) : null}
                    {row.description ? (
                        <span className="line-clamp-2 text-xs text-[var(--td-text-color-placeholder)]">
                            {row.description}
                        </span>
                    ) : null}
                </div>
            ),
            colKey: "displayName",
            title: "模型",
        },
        {
            cell: ({ row }) => {
                const codes = row.capabilities ?? [];

                if (codes.length === 0) {
                    return <span className="text-[var(--td-text-color-placeholder)]">—</span>;
                }

                return (
                    <div className="flex flex-wrap gap-1">
                        {codes.map((code) => (
                            <Tag key={code} size="small" variant="light">
                                {capabilityLabels.get(code) ?? capabilityLabel(code)}
                            </Tag>
                        ))}
                    </div>
                );
            },
            colKey: "capabilities",
            title: "能力",
        },
        {
            cell: ({ row }) => formatTokenLimit(row.contextWindow),
            colKey: "contextWindow",
            title: "上下文窗口",
            width: 120,
        },
        {
            cell: ({ row }) => formatTokenLimit(row.maxOutputTokens),
            colKey: "maxOutputTokens",
            title: "最大输出",
            width: 110,
        },
        {
            cell: ({ row }) =>
                row.supportsReasoning ? (
                    <Tag size="small" theme="success" variant="light">
                        支持
                    </Tag>
                ) : (
                    <span className="text-[var(--td-text-color-placeholder)]">—</span>
                ),
            colKey: "supportsReasoning",
            title: "推理",
            width: 90,
        },
    ];
    const refresh = () => {
        void modelsQuery.refetch();
        void capabilitiesQuery.refetch();
    };

    return (
        <DansPage
            actions={
                <Button
                    icon={<RefreshIcon />}
                    loading={modelsQuery.isFetching || capabilitiesQuery.isFetching}
                    onClick={refresh}
                    variant="outline"
                >
                    刷新
                </Button>
            }
            breadcrumbParents={["AI"]}
            description="模型广场只展示当前工作区已启用渠道提供的模型，按能力筛选并查看上下文与输出限制。"
            icon={<ChartBubbleIcon size={22} />}
            metrics={[
                { label: "可用模型", value: formatCount(models.length) },
                { label: "能力项", value: formatCount(capabilityCount) },
                { label: "支持推理", value: formatCount(reasoningCount) },
            ]}
            section="AI"
            title="模型广场"
        >
            <div className="flex min-w-0 flex-col gap-4">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <div className="w-full min-w-0 sm:w-[320px]">
                        <Input
                            clearable
                            onChange={(value) => setKeyword(value)}
                            placeholder="搜索模型名称、能力或描述"
                            prefixIcon={<SearchIcon />}
                            value={keyword}
                        />
                    </div>
                    <span className="shrink-0 text-xs text-[var(--td-text-color-secondary)]">
                        {filteredModels.length === models.length
                            ? `共 ${models.length} 个模型`
                            : `筛选出 ${filteredModels.length} / ${models.length} 个模型`}
                    </span>
                </div>
                {capabilitiesQuery.error ? (
                    <Alert
                        message={consoleErrorMessage(
                            capabilitiesQuery.error,
                            "能力目录加载失败，模型能力将显示原始标识。",
                        )}
                        theme="warning"
                    />
                ) : null}
                {modelsQuery.isPending ? (
                    <Card bordered className="min-w-0">
                        <Skeleton animation="gradient" rowCol={[1, 2, 1, 2]} />
                    </Card>
                ) : (
                    <ConsoleTable
                        columns={columns}
                        data={filteredModels}
                        error={modelsQuery.error}
                        loading={modelsQuery.isFetching}
                        onRetry={refresh}
                        rowKey="id"
                        title="可用模型"
                    />
                )}
            </div>
        </DansPage>
    );
}
