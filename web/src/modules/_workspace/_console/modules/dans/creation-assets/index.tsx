"use client";

import { useMemo, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { FolderIcon, RefreshIcon } from "tdesign-icons-react";
import { Button, Select, Tabs, Tag } from "tdesign-react";
import type { TableProps } from "tdesign-react";

import {
    assetKindLabel,
    assetSourceLabel,
    assetStatusLabel,
    assetStatusTheme,
    subjectKindLabel,
    subjectStatusLabel,
    subjectVisibilityLabel,
} from "@/modules/_workspace/_index/modules/assets/composables/_library-data";
import { ASSET_KIND_ALL, setAssetKindFilter, useAssetStore } from "@/stores/_workspace/asset-store";

import { ConsoleTable } from "../../../components/console-table";
import { EmptyValue } from "../../../components/empty-value";
import { formatBytes, formatCountOrDash, formatDateTime } from "../../../composables/_format";
import { DansPage } from "../components/page";
import { type Asset, type Subject, getAssetFacets, listAssets, listSubjects } from "../composables/_dans";
import { DANS_CREATION_ASSETS_KEY, DANS_CREATION_ASSET_FACETS_KEY } from "../composables/_query-keys";
import { AssetDetailDrawer, type AssetWithStorage } from "./components/asset-detail-drawer";
import { SubjectDetailDrawer, type SubjectWithAvatar } from "./components/subject-detail-drawer";

const TABS = [
    { label: "资产", value: "assets" },
    { label: "主体", value: "subjects" },
] as const;

type AssetTab = (typeof TABS)[number]["value"];

function facetCount(facets: { key?: string; count?: number }[] | undefined, key: string) {
    return facets?.find((facet) => facet.key === key)?.count;
}

// 提供平台资产和主体目录及详情入口。
export function CreationAssetsView() {
    const [tab, setTab] = useState<AssetTab>("assets");
    const [selectedAsset, setSelectedAsset] = useState<AssetWithStorage>();
    const [selectedSubject, setSelectedSubject] = useState<SubjectWithAvatar>();
    const assetSync = useAssetStore();
    const kindFilter = assetSync.kindFilter;
    const facetsQuery = useQuery({
        queryFn: getAssetFacets,
        queryKey: DANS_CREATION_ASSET_FACETS_KEY,
        refetchInterval: 15000,
    });
    const assetsQuery = useQuery({
        queryFn: () => listAssets(100, kindFilter === ASSET_KIND_ALL ? undefined : kindFilter),
        queryKey: [...DANS_CREATION_ASSETS_KEY, kindFilter],
        refetchInterval: 15000,
    });
    const subjectsQuery = useQuery({
        queryFn: () => listSubjects(100),
        queryKey: ["dans", "creation", "subjects"],
    });
    const assets = assetsQuery.data?.items ?? [];
    const subjects = subjectsQuery.data?.items ?? [];
    const kindOptions = useMemo(
        () => [
            { label: "全部类型", value: ASSET_KIND_ALL },
            ...(facetsQuery.data?.kinds ?? []).flatMap((facet) =>
                facet.key ? [{ label: assetKindLabel(facet.key), value: facet.key }] : [],
            ),
        ],
        [facetsQuery.data?.kinds],
    );
    const activeQuery = tab === "assets" ? assetsQuery : subjectsQuery;
    const refresh = () => {
        void facetsQuery.refetch();
        void assetsQuery.refetch();
        void subjectsQuery.refetch();
    };
    const assetColumns: TableProps<Asset>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="font-medium">{row.name ?? "未命名资产"}</span>
                    <span className="truncate font-mono text-xs text-[var(--td-text-color-secondary)]">{row.id}</span>
                </div>
            ),
            colKey: "name",
            title: "资产",
        },
        {
            cell: ({ row }) => (
                <div className="flex flex-wrap gap-1">
                    <Tag variant="light">{assetKindLabel(row.kind)}</Tag>
                    <Tag variant="light">{assetSourceLabel(row.source)}</Tag>
                </div>
            ),
            colKey: "kind",
            title: "类型 / 来源",
        },
        {
            cell: ({ row }) => (
                <div className="flex flex-col gap-1 text-xs">
                    <span>{row.contentType ?? "—"}</span>
                    <span className="text-[var(--td-text-color-secondary)]">
                        {row.width && row.height ? `${row.width} × ${row.height}` : "—"}
                    </span>
                </div>
            ),
            colKey: "contentType",
            title: "文件",
        },
        { cell: ({ row }) => formatBytes(row.size), colKey: "size", title: "大小" },
        {
            cell: ({ row }) => (
                <Tag theme={assetStatusTheme(row.status)} variant="light">
                    {assetStatusLabel(row.status)}
                </Tag>
            ),
            colKey: "status",
            title: "状态",
        },
        { cell: ({ row }) => formatDateTime(row.createdAt), colKey: "createdAt", title: "创建时间" },
        {
            align: "right",
            cell: ({ row }) => (
                <Button
                    onClick={(event) => {
                        event.stopPropagation();
                        setSelectedAsset(row);
                    }}
                    size="small"
                    variant="text"
                >
                    详情
                </Button>
            ),
            colKey: "detail",
            title: "操作",
            width: 88,
        },
    ];
    const subjectColumns: TableProps<Subject>["columns"] = [
        {
            cell: ({ row }) => (
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="font-medium">{row.name ?? "未命名主体"}</span>
                    <span className="truncate text-xs text-[var(--td-text-color-secondary)]">
                        {row.description ?? row.id}
                    </span>
                </div>
            ),
            colKey: "name",
            title: "主体",
        },
        { cell: ({ row }) => subjectKindLabel(row.kind), colKey: "kind", title: "类型" },
        {
            cell: ({ row }) => subjectVisibilityLabel(row.visibility),
            colKey: "visibility",
            title: "可见性",
        },
        {
            cell: ({ row }) => (
                <Tag theme={row.status === "active" ? "success" : "default"} variant="light">
                    {subjectStatusLabel(row.status)}
                </Tag>
            ),
            colKey: "status",
            title: "状态",
        },
        { cell: ({ row }) => row.ownerId ?? <EmptyValue />, colKey: "ownerId", title: "所属账号" },
        { cell: ({ row }) => formatDateTime(row.createdAt), colKey: "createdAt", title: "创建时间" },
        {
            align: "right",
            cell: ({ row }) => (
                <Button
                    onClick={(event) => {
                        event.stopPropagation();
                        setSelectedSubject(row);
                    }}
                    size="small"
                    variant="text"
                >
                    详情
                </Button>
            ),
            colKey: "detail",
            title: "操作",
            width: 88,
        },
    ];

    return (
        <>
            <DansPage
                actions={
                    <Button
                        icon={<RefreshIcon />}
                        loading={activeQuery.isFetching || facetsQuery.isFetching}
                        onClick={refresh}
                        variant="outline"
                    >
                        刷新
                    </Button>
                }
                description="资产目录展示平台范围类型与来源分布，资产明细和主体使用管理员范围接口返回。"
                icon={<FolderIcon size={22} />}
                metrics={[
                    { label: "资产总量", value: formatCountOrDash(facetsQuery.data?.total) },
                    { label: "图片资产", value: formatCountOrDash(facetCount(facetsQuery.data?.kinds, "image")) },
                    { label: "视频资产", value: formatCountOrDash(facetCount(facetsQuery.data?.kinds, "video")) },
                    { label: "主体总量", value: formatCountOrDash(subjectsQuery.data?.items?.length) },
                ]}
                section="创作"
                title="资产与主体"
            >
                <Tabs
                    list={TABS.map((item) => ({ label: item.label, value: item.value }))}
                    onChange={(value) => setTab(String(value) as AssetTab)}
                    value={tab}
                />
                {tab === "assets" ? (
                    <ConsoleTable
                        columns={assetColumns}
                        data={assets}
                        error={assetsQuery.error}
                        loading={assetsQuery.isPending}
                        onRetry={() => void assetsQuery.refetch()}
                        rowKey="id"
                        tableProps={{ onRowClick: ({ row }) => setSelectedAsset(row) }}
                        title="资产列表"
                        toolbar={
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm text-[var(--td-text-color-secondary)]">类型</span>
                                <Select
                                    onChange={(value) => setAssetKindFilter(String(value ?? ASSET_KIND_ALL))}
                                    options={kindOptions}
                                    style={{ width: 160 }}
                                    value={kindFilter}
                                />
                                {assetSync.lastAssetId ? (
                                    <Tag theme="success" variant="light">
                                        最近入库 {assetSync.lastAssetId.slice(0, 8)}
                                    </Tag>
                                ) : null}
                            </div>
                        }
                    />
                ) : (
                    <ConsoleTable
                        columns={subjectColumns}
                        data={subjects}
                        error={subjectsQuery.error}
                        loading={subjectsQuery.isPending}
                        onRetry={() => void subjectsQuery.refetch()}
                        rowKey="id"
                        tableProps={{ onRowClick: ({ row }) => setSelectedSubject(row) }}
                        title="主体列表"
                    />
                )}
            </DansPage>
            {selectedAsset ? (
                <AssetDetailDrawer
                    asset={selectedAsset}
                    key={selectedAsset.id}
                    onClose={() => setSelectedAsset(undefined)}
                />
            ) : null}
            {selectedSubject ? (
                <SubjectDetailDrawer
                    key={selectedSubject.id}
                    onClose={() => setSelectedSubject(undefined)}
                    subject={selectedSubject}
                />
            ) : null}
        </>
    );
}
