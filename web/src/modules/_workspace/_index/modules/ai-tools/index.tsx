"use client";

import { useMemo, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Sparkles } from "lucide-react";
import { Alert, Button, Loading, Tabs, Tag } from "tdesign-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { listAiCapabilities } from "@/modules/_workspace/_console/modules/dans/composables/_dans";
import {
    AI_CAPABILITIES_KEY,
    AI_CHAT_CATALOG_QUERY_KEY,
} from "@/modules/_workspace/_console/modules/dans/composables/_query-keys";
import { getAiChatCatalog } from "@/modules/_workspace/_index/components/ai-chat-composer/chat-input-catalog";
import {
    CREATION_CATALOG_QUERY_KEY,
    getCreationCatalog,
} from "@/modules/_workspace/_index/modules/create/composables/_generation";

import { AiToolCard } from "./components/ai-tool-card";
import { ToolConfigDrawer } from "./components/tool-config-drawer";
import { type AiToolDefinition, type AiToolMediaType, buildAiTools } from "./composables/_tool-catalog";
import styles from "./styles/ai-tools.module.css";

type AiToolTab = "all" | AiToolMediaType;

const AI_TOOL_TABS: ReadonlyArray<{ label: string; value: AiToolTab }> = [
    { label: "全部", value: "all" },
    { label: "文本", value: "text" },
    { label: "图像", value: "image" },
    { label: "视频", value: "video" },
    { label: "音频", value: "audio" },
];

export function AiToolsView() {
    const [activeTab, setActiveTab] = useState<AiToolTab>("all");
    const [selectedTool, setSelectedTool] = useState<AiToolDefinition>();
    const chatCatalogQuery = useQuery({
        queryFn: getAiChatCatalog,
        queryKey: AI_CHAT_CATALOG_QUERY_KEY,
        staleTime: 60_000,
    });
    const creationCatalogQuery = useQuery({
        queryFn: getCreationCatalog,
        queryKey: CREATION_CATALOG_QUERY_KEY,
        staleTime: 60_000,
    });
    const capabilitiesQuery = useQuery({
        queryFn: listAiCapabilities,
        queryKey: AI_CAPABILITIES_KEY,
        staleTime: 30_000,
    });
    const tools = useMemo(
        () =>
            buildAiTools({
                capabilities: capabilitiesQuery.data,
                chatCatalog: chatCatalogQuery.data,
                creationCatalog: creationCatalogQuery.data,
            }),
        [capabilitiesQuery.data, chatCatalogQuery.data, creationCatalogQuery.data],
    );
    const disabledTabs = useMemo(() => {
        const disabled = new Set<AiToolTab>();

        for (const tab of AI_TOOL_TABS) {
            if (tab.value === "all") {
                continue;
            }
            const categoryTools = tools.filter((tool) => tool.mediaType === tab.value);

            if (categoryTools.length > 0 && categoryTools.every((tool) => !tool.enabled)) {
                disabled.add(tab.value);
            }
        }

        return disabled;
    }, [tools]);
    const loading = chatCatalogQuery.isPending || creationCatalogQuery.isPending || capabilitiesQuery.isPending;
    const catalogsUnavailable = !chatCatalogQuery.data && !creationCatalogQuery.data;
    const fatalError = catalogsUnavailable && (chatCatalogQuery.isError || creationCatalogQuery.isError);
    const partialError =
        !fatalError && (chatCatalogQuery.isError || creationCatalogQuery.isError || capabilitiesQuery.isError);
    const unavailableCapabilities = new Set(tools.filter((tool) => !tool.enabled).map((tool) => tool.capabilityKey))
        .size;
    const modelCount = new Set(
        tools.flatMap((tool) =>
            tool.enabled ? tool.models.map((model) => `${model.provider ?? ""}:${model.id}`) : [],
        ),
    ).size;
    const empty = !loading && !fatalError && tools.every((tool) => tool.models.length === 0);
    const effectiveTab: AiToolTab = disabledTabs.has(activeTab) ? "all" : activeTab;
    const visibleTools = effectiveTab === "all" ? tools : tools.filter((tool) => tool.mediaType === effectiveTab);
    const tabList = AI_TOOL_TABS.map((tab) => {
        const disabled = disabledTabs.has(tab.value);

        return {
            disabled,
            label: disabled ? `${tab.label} · 停用` : tab.label,
            value: tab.value,
        };
    });
    const retryAll = () => {
        void Promise.all([chatCatalogQuery.refetch(), creationCatalogQuery.refetch(), capabilitiesQuery.refetch()]);
    };

    return (
        <section aria-labelledby="ai-tools-page-title" className={styles.page}>
            <div className={styles.scroller}>
                <div className={styles.content}>
                    <header className={styles.hero}>
                        <h1 className={styles.pageTitle} id="ai-tools-page-title">
                            AI 工具
                        </h1>
                        <p className={styles.subtitle}>
                            来自当前工作区的真实能力目录，按文本、图像、视频和音频隔离模型；打开卡片即可配置参数并跟踪生成任务。
                        </p>
                        <div className={styles.summary}>
                            <Tag size="small" theme="primary" variant="light">
                                {loading ? "正在读取能力目录" : `${tools.length} 个工具 · ${modelCount} 个可用模型`}
                            </Tag>
                            {!loading && unavailableCapabilities > 0 ? (
                                <Tag size="small" theme="warning" variant="light">
                                    {unavailableCapabilities} 个能力停用
                                </Tag>
                            ) : null}
                        </div>
                    </header>

                    <div aria-label="工具分类" className={styles.tabsBar}>
                        <Tabs
                            list={tabList}
                            onChange={(value) => {
                                const tab = AI_TOOL_TABS.find((item) => item.value === String(value));

                                if (tab && !disabledTabs.has(tab.value)) {
                                    setActiveTab(tab.value);
                                }
                            }}
                            value={effectiveTab}
                        />
                    </div>

                    {partialError ? (
                        <Alert
                            className={styles.catalogAlert}
                            message={
                                capabilitiesQuery.isError
                                    ? "能力停用状态读取失败，当前卡片可能暂时无法反映后台停用配置。"
                                    : "部分模型目录加载失败，相关工具可能暂时缺少可选模型。"
                            }
                            operation={
                                <Button onClick={retryAll} size="small" variant="text">
                                    重新加载
                                </Button>
                            }
                            theme="warning"
                        />
                    ) : null}

                    {loading ? (
                        <div className={styles.statePanel}>
                            <Loading loading size="24px" />
                            <span className={styles.stateTitle}>正在加载工具目录</span>
                            <span className={styles.stateCopy}>从当前工作区读取真实能力、模型和参数配置。</span>
                        </div>
                    ) : fatalError ? (
                        <div className={styles.statePanel} role="alert">
                            <span className={styles.stateTitle}>工具目录加载失败</span>
                            <span className={styles.stateCopy}>
                                {consoleErrorMessage(chatCatalogQuery.error ?? creationCatalogQuery.error)}
                            </span>
                            <Button onClick={retryAll} variant="outline">
                                <RefreshCw size={15} />
                                重新加载
                            </Button>
                        </div>
                    ) : empty ? (
                        <div className={styles.statePanel}>
                            <span aria-hidden className={styles.stateIcon}>
                                <Sparkles size={26} />
                            </span>
                            <span className={styles.stateTitle}>当前没有可用模型</span>
                            <span className={styles.stateCopy}>
                                在 AI 服务商中启用模型或恢复能力后会自动显示在这里。
                            </span>
                        </div>
                    ) : (
                        <div className={styles.grid}>
                            {visibleTools.map((tool) => (
                                <AiToolCard key={tool.key} onSelect={() => setSelectedTool(tool)} tool={tool} />
                            ))}
                        </div>
                    )}
                </div>
            </div>
            {selectedTool ? (
                <ToolConfigDrawer
                    key={selectedTool.key}
                    onClose={() => setSelectedTool(undefined)}
                    tool={selectedTool}
                />
            ) : null}
        </section>
    );
}
