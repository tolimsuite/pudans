"use client";

import { useRouter } from "next/navigation";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Sparkles } from "lucide-react";
import { Button, Card, Loading, Tag } from "tdesign-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { type AiToolDescriptor, listAiTools } from "@/modules/_workspace/_console/modules/dans/composables/_dans";
import { INDEX_PAGE_KEYS, indexPageHref } from "@/routes/(_workspace)/(_index)/paths";

import styles from "./styles/ai-tools.module.css";

const AI_TOOLS_QUERY_KEY = ["index", "ai-tools", "catalog"] as const;

function AiToolCard({ onSelect, tool }: { onSelect: () => void; tool: AiToolDescriptor }) {
    const label = tool.label?.trim() || tool.key;
    const description = tool.description?.trim();

    return (
        <div className={styles.cardShell}>
            <Card bordered bodyClassName={styles.cardBody} className={styles.card}>
                <div className={styles.body}>
                    <span aria-hidden className={styles.icon}>
                        <Sparkles size={18} />
                    </span>
                    <div className={styles.text}>
                        <div className={styles.titleRow}>
                            <span className={styles.cardTitle} title={label}>
                                {label}
                            </span>
                            <span className={styles.key}>{tool.key}</span>
                        </div>
                        {description ? <span className={styles.description}>{description}</span> : null}
                    </div>
                </div>
            </Card>
            <Button
                aria-label={`${label}：进入创作页面`}
                className={styles.overlay}
                onClick={onSelect}
                type="button"
                variant="text"
            />
        </div>
    );
}

export function AiToolsView() {
    const router = useRouter();
    const toolsQuery = useQuery({
        queryKey: AI_TOOLS_QUERY_KEY,
        queryFn: listAiTools,
        staleTime: 60_000,
    });
    const tools = (toolsQuery.data ?? []).filter((tool) => tool.enabled !== false);

    return (
        <section aria-labelledby="ai-tools-page-title" className={styles.page}>
            <div className={styles.scroller}>
                <div className={styles.content}>
                    <header className={styles.hero}>
                        <h1 className={styles.pageTitle} id="ai-tools-page-title">
                            AI 工具
                        </h1>
                        <p className={styles.subtitle}>
                            以下工具来自当前工作区的生成目录，点击卡片进入对应的创作流程。
                        </p>
                        <div className={styles.summary}>
                            <Tag size="small" variant="outline">
                                {toolsQuery.isPending ? "正在读取" : `${tools.length} 个可用工具`}
                            </Tag>
                        </div>
                    </header>

                    {toolsQuery.isPending ? (
                        <div className={styles.statePanel}>
                            <Loading loading size="24px" />
                            <span className={styles.stateTitle}>正在加载工具目录</span>
                            <span className={styles.stateCopy}>从当前工作区读取已启用的生成工具。</span>
                        </div>
                    ) : toolsQuery.isError ? (
                        <div className={styles.statePanel} role="alert">
                            <span className={styles.stateTitle}>工具目录加载失败</span>
                            <span className={styles.stateCopy}>{consoleErrorMessage(toolsQuery.error)}</span>
                            <Button onClick={() => void toolsQuery.refetch()} variant="outline">
                                <RefreshCw size={15} />
                                重新加载
                            </Button>
                        </div>
                    ) : tools.length === 0 ? (
                        <div className={styles.statePanel}>
                            <span aria-hidden className={styles.stateIcon}>
                                <Sparkles size={26} />
                            </span>
                            <span className={styles.stateTitle}>当前没有可用工具</span>
                            <span className={styles.stateCopy}>工作区启用生成工具后会自动显示在这里。</span>
                        </div>
                    ) : (
                        <div className={styles.grid}>
                            {tools.map((tool) => (
                                <AiToolCard
                                    key={tool.key}
                                    onSelect={() => router.push(indexPageHref(INDEX_PAGE_KEYS.create))}
                                    tool={tool}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
