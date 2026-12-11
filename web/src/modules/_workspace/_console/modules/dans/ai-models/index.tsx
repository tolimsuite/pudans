"use client";

import { useMemo, useState } from "react";

import { CpuIcon, RefreshIcon } from "tdesign-icons-react";
import { Button, RadioGroup } from "tdesign-react";

import { formatCount } from "../../../composables/_format";
import { ModelMatrixTable } from "../components/model-matrix-table";
import { DansPage } from "../components/page";
import { useModelMatrix } from "../composables/_model-matrix-query";
import { DefaultRouting } from "./components/default-routing";
import { RouteTable } from "./components/route-table";

const TABS = [
    { label: "逻辑模型", value: "models" },
    { label: "渠道路由", value: "routes" },
    { label: "默认模型", value: "defaults" },
] as const;

type ModelTab = (typeof TABS)[number]["value"];

export function AiModelsView() {
    const [tab, setTab] = useState<ModelTab>("models");
    const [routeKeyword, setRouteKeyword] = useState("");
    const [routeModelId, setRouteModelId] = useState("all");
    const [routeStatus, setRouteStatus] = useState("all");
    const matrix = useModelMatrix();
    const { defaults, error, loading, metrics, models, refresh, refreshing, rows, routes } = matrix;
    const routeCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const route of routes) {
            if (!route.modelId) {
                continue;
            }
            counts.set(route.modelId, (counts.get(route.modelId) ?? 0) + 1);
        }

        return counts;
    }, [routes]);
    const showRoutes = (modelId: string) => {
        setRouteKeyword("");
        setRouteModelId(modelId);
        setRouteStatus("all");
        setTab("routes");
    };
    const showAllRoutes = () => {
        setRouteKeyword("");
        setRouteModelId("all");
        setRouteStatus("all");
    };
    const changeTab = (next: ModelTab) => {
        if (next === "routes" && tab !== "routes") {
            showAllRoutes();
        }
        setTab(next);
    };
    const showModels = () => setTab("models");

    return (
        <DansPage
            actions={
                <Button icon={<RefreshIcon />} loading={refreshing} onClick={refresh} variant="outline">
                    刷新
                </Button>
            }
            icon={<CpuIcon size={22} />}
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
            title="模型与路由"
        >
            <RadioGroup
                className="w-fit"
                onChange={(value) => changeTab(String(value) as ModelTab)}
                options={TABS.map((item) => ({ label: item.label, value: item.value }))}
                theme="button"
                value={tab}
                variant="default-filled"
            />
            {tab === "models" ? (
                <ModelMatrixTable
                    error={error}
                    loading={loading}
                    metrics={metrics}
                    onRetry={() => void refresh()}
                    onShowRoutes={showRoutes}
                    rows={rows}
                />
            ) : tab === "routes" ? (
                <RouteTable
                    error={error}
                    keyword={routeKeyword}
                    loading={loading}
                    modelId={routeModelId}
                    models={models}
                    onKeywordChange={setRouteKeyword}
                    onModelChange={setRouteModelId}
                    onRetry={() => void refresh()}
                    onShowAll={showAllRoutes}
                    onStatusChange={setRouteStatus}
                    routeCounts={routeCounts}
                    routes={routes}
                    status={routeStatus}
                />
            ) : (
                <DefaultRouting
                    defaults={defaults}
                    error={error}
                    loading={loading}
                    models={models}
                    onRetry={() => void refresh()}
                    onShowModels={showModels}
                    onShowRoutes={showRoutes}
                    routes={routes}
                />
            )}
        </DansPage>
    );
}
