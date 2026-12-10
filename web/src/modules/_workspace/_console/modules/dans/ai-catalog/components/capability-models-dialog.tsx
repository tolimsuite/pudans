"use client";

import { useRouter } from "next/navigation";

import { useQuery } from "@tanstack/react-query";
import { Button, Tag } from "tdesign-react";
import type { TableProps } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { CONSOLE_WORKSPACE_KEY } from "@/composables/workspace-navigation";

import { ConsoleTable } from "../../../../components/console-table";
import { formatCount, formatDateTime } from "../../../../composables/_format";
import { type AiCapability, type AiCapabilityModel, listAiCapabilityModels } from "../../composables/_dans";
import { matrixModalityLabel, providerLabel } from "../../composables/_model-matrix";
import { aiCapabilityModelsKey } from "../../composables/_query-keys";

const AI_MODELS_MENU_GROUP = "dans";
const AI_MODELS_MENU_KEY = "ai-models";

// 与动态菜单的路径约定保持一致，直接落到模型与路由页。
function aiModelsPath(workspace: string): string {
    return `/workspace/${encodeURIComponent(workspace)}?${AI_MODELS_MENU_GROUP}=${AI_MODELS_MENU_KEY}`;
}

type CapabilityModelsDialogProps = {
    capability: AiCapability;
    onClose: () => void;
};

export function CapabilityModelsDialog({ capability, onClose }: CapabilityModelsDialogProps) {
    const router = useRouter();
    const modelsQuery = useQuery({
        queryFn: () => listAiCapabilityModels(capability.key),
        queryKey: aiCapabilityModelsKey(capability.key),
    });
    const models = modelsQuery.data ?? [];
    const columns: TableProps<AiCapabilityModel>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="truncate">{row.displayName}</span>
                    <span className="truncate font-mono text-xs text-[var(--td-text-color-secondary)]">
                        {row.logicalName}
                    </span>
                </div>
            ),
            colKey: "displayName",
            title: "模型名称",
        },
        {
            cell: ({ row }) => matrixModalityLabel(row.capability ?? ""),
            colKey: "capability",
            title: "模型类型",
        },
        { cell: ({ row }) => providerLabel(row.provider ?? ""), colKey: "provider", title: "接入渠道" },
        {
            cell: ({ row }) => (
                <Tag theme={row.status === "active" ? "success" : "default"} variant="light">
                    {row.status === "active" ? "正常" : "已停用"}
                </Tag>
            ),
            colKey: "status",
            title: "状态",
        },
        { cell: ({ row }) => row.upstreamModelKey, colKey: "upstreamModelKey", title: "上游模型键" },
        { cell: ({ row }) => formatDateTime(row.updatedAt), colKey: "updatedAt", title: "更新时间" },
    ];

    return (
        <GlobalDialog
            footer={
                <div className="flex items-center justify-end gap-2">
                    <Button onClick={onClose} variant="outline">
                        关闭
                    </Button>
                    <Button onClick={() => router.push(aiModelsPath(CONSOLE_WORKSPACE_KEY))} theme="primary">
                        去【模型与路由】配置
                    </Button>
                </div>
            }
            onClose={onClose}
            open
            title={`【${capability.label ?? capability.key}】能力可用模型列表`}
            width={880}
        >
            <ConsoleTable
                cardless
                columns={columns}
                data={models}
                error={modelsQuery.error}
                loading={modelsQuery.isPending}
                onRetry={() => void modelsQuery.refetch()}
                rowKey="id"
                title={`共 ${formatCount(models.length)} 个可用模型`}
            />
        </GlobalDialog>
    );
}
