"use client";

import { ChartBubbleIcon, RefreshIcon } from "tdesign-icons-react";
import { Button } from "tdesign-react";

import { formatCount } from "../../../composables/_format";
import { ModelMatrixTable } from "../components/model-matrix-table";
import { DansPage } from "../components/page";
import { useModelMatrix } from "../composables/_model-matrix-query";
import { UserModelCatalog } from "./components/user-model-catalog";

// 管理端保留完整矩阵，用户端复用同一路由但只读可见模型目录。
export function ModelPlazaView({ readOnly = false }: { readOnly?: boolean }) {
    return readOnly ? <UserModelCatalog /> : <ManagedModelPlaza />;
}

function ManagedModelPlaza() {
    const { error, loading, plazaMetrics: metrics, plazaRows: rows, refresh, refreshing } = useModelMatrix();

    return (
        <DansPage
            actions={
                <Button icon={<RefreshIcon />} loading={refreshing} onClick={() => void refresh()} variant="outline">
                    刷新
                </Button>
            }
            description="模型广场仅展示当前工作区已启用并且存在可用渠道路由的模型；停用渠道、移除服务商或路由后会同步消失。"
            icon={<ChartBubbleIcon size={22} />}
            metrics={[
                { label: "模型总数", value: formatCount(metrics.total) },
                { label: "启用模型", value: formatCount(metrics.enabled) },
                { label: "渠道路由", value: formatCount(metrics.routes) },
                {
                    label: "默认路由",
                    value: metrics.defaultsConfigured ? formatCount(metrics.defaultRoutes) : "未配置",
                },
            ]}
            section="AI"
            title="模型广场"
        >
            <ModelMatrixTable
                error={error}
                loading={loading}
                metrics={metrics}
                onRetry={() => void refresh()}
                rows={rows}
            />
        </DansPage>
    );
}
