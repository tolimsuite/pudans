"use client";

import { useMemo, useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import {
    AudioIcon,
    ChartBubbleIcon,
    ChatIcon,
    DataBaseIcon,
    FileSettingIcon,
    ImageIcon,
    SearchIcon,
    TimeIcon,
    ToolsIcon,
    VideoIcon,
} from "tdesign-icons-react";
import {
    Alert,
    Button,
    Card,
    Empty,
    Input,
    Link,
    MessagePlugin,
    Select,
    Skeleton,
    Switch,
    Tag,
    Tooltip,
} from "tdesign-react";

import { confirmGlobalDialog } from "@/components/ui";

import { CopyableIdentifier } from "../../../../components/copyable-identifier";
import { consoleErrorMessage } from "../../../../composables/_errors";
import { formatCount, formatDateTime } from "../../../../composables/_format";
import { invalidateAiRuntimeCaches } from "../../composables/_ai-cache";
import type { AiCapability } from "../../composables/_dans";
import { updateAiCapabilityStatus } from "../../composables/_dans";
import { AI_CAPABILITIES_KEY } from "../../composables/_query-keys";
import { CATALOG_STATUS_OPTIONS } from "../composables/_catalog";
import { CapabilityModelsDialog } from "./capability-models-dialog";

const CAPABILITY_ICONS: Record<string, typeof ChatIcon> = {
    audio: AudioIcon,
    chat: ChatIcon,
    embedding: ChartBubbleIcon,
    image: ImageIcon,
    rerank: DataBaseIcon,
    video: VideoIcon,
};

type CapabilityGridProps = {
    canManage: boolean;
    capabilities: AiCapability[];
    error?: unknown;
    loading: boolean;
    onRetry: () => void;
};

export function CapabilityGrid({ canManage, capabilities, error, loading, onRetry }: CapabilityGridProps) {
    const queryClient = useQueryClient();
    const [keyword, setKeyword] = useState("");
    const [status, setStatus] = useState("all");
    const [pendingKey, setPendingKey] = useState<string>();
    const [drilldown, setDrilldown] = useState<AiCapability>();
    const normalizedKeyword = keyword.trim().toLowerCase();
    const hasFilters = Boolean(keyword) || status !== "all";
    const filteredCapabilities = useMemo(
        () =>
            capabilities.filter((capability) => {
                if (status === "enabled" && !capability.enabled) {
                    return false;
                }
                if (status === "disabled" && capability.enabled) {
                    return false;
                }
                if (!normalizedKeyword) {
                    return true;
                }

                return [capability.key, capability.label, capability.description, capability.source].some((value) =>
                    value?.toLowerCase().includes(normalizedKeyword),
                );
            }),
        [capabilities, normalizedKeyword, status],
    );
    const resetFilters = () => {
        setKeyword("");
        setStatus("all");
    };
    const applyStatus = async (capability: AiCapability, enabled: boolean) => {
        setPendingKey(capability.key);
        try {
            const updated = await updateAiCapabilityStatus(capability.key, enabled);
            queryClient.setQueryData<AiCapability[]>(AI_CAPABILITIES_KEY, (current = []) =>
                current.map((item) => (item.key === capability.key ? updated : item)),
            );
            void MessagePlugin.success("能力状态已更新");
            await invalidateAiRuntimeCaches(queryClient);
        } catch (mutationError) {
            void MessagePlugin.error(consoleErrorMessage(mutationError, "能力状态更新失败。"));
            await queryClient.invalidateQueries({ queryKey: AI_CAPABILITIES_KEY });
        } finally {
            setPendingKey(undefined);
        }
    };
    const toggleCapability = (capability: AiCapability, enabled: boolean) => {
        if (!canManage || pendingKey) {
            return;
        }
        if (enabled) {
            void applyStatus(capability, true);
            return;
        }

        confirmGlobalDialog({
            cancelText: "取消",
            confirmText: "确定停用",
            content: "停用该能力后，前台相关模型将不可用，确定停用吗？",
            danger: true,
            onConfirm: () => void applyStatus(capability, false),
            title: "停用能力",
        });
    };

    if (error) {
        return (
            <Alert
                message={consoleErrorMessage(error)}
                operation={
                    <Button onClick={onRetry} size="small" variant="text">
                        重试
                    </Button>
                }
                theme="error"
            />
        );
    }

    if (loading) {
        return (
            <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                {Array.from({ length: 6 }, (_, index) => (
                    <Card bordered className="min-w-0" key={index}>
                        <Skeleton animation="gradient" rowCol={[1, 2, 1, 2]} />
                    </Card>
                ))}
            </div>
        );
    }

    if (capabilities.length === 0) {
        return (
            <Card bordered={false}>
                <Empty description="当前可用模型和运行时工具还没有提供任何能力。" />
            </Card>
        );
    }

    if (filteredCapabilities.length === 0) {
        return (
            <Card bordered={false}>
                <Empty
                    action={
                        <Button onClick={resetFilters} variant="outline">
                            清除筛选
                        </Button>
                    }
                    description="没有匹配的能力。"
                />
            </Card>
        );
    }

    return (
        <div className="flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <div className="w-full min-w-0 sm:w-[300px]">
                        <Input
                            clearable
                            onChange={(value) => setKeyword(value)}
                            placeholder="搜索能力名称、键或说明"
                            prefixIcon={<SearchIcon />}
                            value={keyword}
                        />
                    </div>
                    <div className="w-full min-w-0 sm:w-[140px]">
                        <Select
                            onChange={(value) => setStatus(String(value))}
                            options={CATALOG_STATUS_OPTIONS.map((option) => ({ ...option }))}
                            value={status}
                        />
                    </div>
                    {hasFilters ? (
                        <Button onClick={resetFilters} size="small" variant="text">
                            清除筛选
                        </Button>
                    ) : null}
                </div>
                <span className="shrink-0 text-xs text-[var(--td-text-color-secondary)]">
                    {filteredCapabilities.length === capabilities.length
                        ? `共 ${formatCount(capabilities.length)} 项能力`
                        : `筛选出 ${formatCount(filteredCapabilities.length)} / ${formatCount(capabilities.length)} 项能力`}
                </span>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                {filteredCapabilities.map((capability) => (
                    <CapabilityCard
                        capability={capability}
                        canManage={canManage}
                        key={capability.key}
                        loading={pendingKey === capability.key}
                        onShowModels={() => setDrilldown(capability)}
                        onToggle={(enabled) => toggleCapability(capability, enabled)}
                        switching={Boolean(pendingKey)}
                    />
                ))}
            </div>
            {drilldown ? (
                <CapabilityModelsDialog capability={drilldown} onClose={() => setDrilldown(undefined)} />
            ) : null}
        </div>
    );
}

function CapabilityCard({
    canManage,
    capability,
    loading,
    onShowModels,
    onToggle,
    switching,
}: {
    canManage: boolean;
    capability: AiCapability;
    loading: boolean;
    onShowModels: () => void;
    onToggle: (enabled: boolean) => void;
    switching: boolean;
}) {
    const Icon = CAPABILITY_ICONS[capability.key] ?? FileSettingIcon;
    const sourceLabel = capability.source === "tool" ? "运行时工具" : "模型能力";
    const description =
        capability.description?.trim() ||
        (capability.source === "tool"
            ? "由运行时能力注册表提供，停用后 Agent 不再获得该工具。"
            : "由当前可用模型提供，停用后前台模型列表立即隐藏。");

    return (
        <Card
            bordered
            className={`h-full min-w-0 transition-colors ${
                capability.enabled ? "hover:border-[var(--td-brand-color)]" : "opacity-80"
            }`}
        >
            <article className="flex h-full min-w-0 flex-col gap-4">
                <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--td-brand-color-light)] text-[var(--td-brand-color)]">
                        <Icon size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-start justify-between gap-3">
                            <div className="min-w-0">
                                <h3
                                    className="m-0 truncate text-base font-semibold"
                                    title={capability.label ?? capability.key}
                                >
                                    {capability.label ?? capability.key}
                                </h3>
                                <div className="mt-1 min-w-0">
                                    <CopyableIdentifier
                                        className="max-w-full"
                                        display={
                                            <span className="min-w-0 truncate" title={capability.key}>
                                                {capability.key}
                                            </span>
                                        }
                                        quiet
                                        value={capability.key}
                                    />
                                </div>
                            </div>
                            {canManage ? (
                                <div className="flex shrink-0 flex-col items-end gap-1">
                                    <Switch
                                        aria-label={`${capability.label ?? capability.key} 启用状态`}
                                        disabled={switching && !loading}
                                        loading={loading}
                                        onChange={(value) => {
                                            if (typeof value === "boolean") {
                                                onToggle(value);
                                            }
                                        }}
                                        size="small"
                                        value={capability.enabled}
                                    />
                                    <span className="text-[11px] text-[var(--td-text-color-secondary)]">
                                        {capability.enabled ? "已启用" : "已停用"}
                                    </span>
                                </div>
                            ) : (
                                <Tag theme={capability.enabled ? "success" : "default"} variant="light">
                                    {capability.enabled ? "启用" : "停用"}
                                </Tag>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    <Tag theme={capability.source === "tool" ? "warning" : "primary"} variant="light">
                        {sourceLabel}
                    </Tag>
                    {capability.source === "model" ? (
                        <Tooltip content="点击查看具体模型列表" placement="top">
                            <Link onClick={onShowModels} theme="primary" underline>
                                {formatCount(capability.modelCount ?? 0)} 个可用模型
                            </Link>
                        </Tooltip>
                    ) : null}
                </div>

                <p className="m-0 line-clamp-2 min-h-10 text-sm text-[var(--td-text-color-secondary)]">{description}</p>

                <div className="mt-auto flex min-w-0 items-center justify-between gap-2 border-t border-[var(--td-border-level-1-color)] pt-3 text-xs text-[var(--td-text-color-placeholder)]">
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                        <ToolsIcon size={14} />
                        <span className="truncate">{capability.source === "tool" ? "Agent 工具" : "前台目录"}</span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1.5">
                        <TimeIcon size={14} />
                        {capability.updatedAt ? `更新于 ${formatDateTime(capability.updatedAt)}` : "未调整过"}
                    </span>
                </div>
            </article>
        </Card>
    );
}
