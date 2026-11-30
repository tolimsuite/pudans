"use client";

import { useRef, useState } from "react";

import { RadioGroup, Tag } from "tdesign-react";

import { DemoBadge } from "@/demo/components/demo-badge";

import { AiToolCard } from "./components/ai-tool-card";
import { AiToolDrawer } from "./components/ai-tool-drawer";
import { AI_TOOLS, AI_TOOL_CATEGORIES, type AiTool, type AiToolCategory } from "./composables/_ai-tool-catalog";
import styles from "./styles/ai-tools.module.css";

const CATEGORY_OPTIONS = AI_TOOL_CATEGORIES.map((category) => ({ label: category, value: category }));

function matchesCategory(tool: AiTool, category: AiToolCategory): boolean {
    if (category === "全部") {
        return true;
    }

    if (category === "精选") {
        return tool.featured;
    }

    return tool.category === category;
}

export function AiToolsView() {
    const [activeCategory, setActiveCategory] = useState<AiToolCategory>(AI_TOOL_CATEGORIES[0]);
    const [selectedTool, setSelectedTool] = useState<AiTool>();
    const scrollerRef = useRef<HTMLDivElement>(null);
    const visibleTools = AI_TOOLS.filter((tool) => matchesCategory(tool, activeCategory));

    const selectCategory = (category: AiToolCategory) => {
        setActiveCategory(category);
        scrollerRef.current?.scrollTo({ top: 0 });
    };

    return (
        <section aria-labelledby="ai-tools-page-title" className={styles.page}>
            <div className={styles.scroller} ref={scrollerRef}>
                <div className={styles.content}>
                    <header className={styles.hero}>
                        <div className={styles.heroMeta}>
                            <DemoBadge />
                            <span className={styles.heroNote}>本地演示目录 · 生成结果仅用于界面演示</span>
                        </div>
                        <h1 className={styles.title} id="ai-tools-page-title">
                            创作所需 一应俱全
                        </h1>
                        <p className={styles.subtitle}>
                            选择工具体验模拟创作流程；所有结果均为演示，不会调用真实模型。
                        </p>
                        <div className={styles.categoryBar}>
                            <RadioGroup
                                className={styles.categories}
                                onChange={(value) => selectCategory(value as AiToolCategory)}
                                options={CATEGORY_OPTIONS}
                                theme="button"
                                value={activeCategory}
                                variant="default-filled"
                            />
                        </div>
                    </header>

                    <section aria-labelledby="ai-tools-results-title" className={styles.results}>
                        <div className={styles.resultsHeader}>
                            <h2 className={styles.resultsTitle} id="ai-tools-results-title">
                                {activeCategory === "全部" ? "全部工具" : activeCategory}
                            </h2>
                            <Tag size="small" variant="outline">
                                {visibleTools.length} 个工具
                            </Tag>
                        </div>
                        <div className={styles.grid}>
                            {visibleTools.map((tool) => (
                                <AiToolCard
                                    badge={tool.badge}
                                    category={tool.category}
                                    cover={tool.cover}
                                    description={tool.description}
                                    key={tool.id}
                                    onSelect={() => setSelectedTool(tool)}
                                    title={tool.title}
                                />
                            ))}
                        </div>
                    </section>
                </div>
            </div>

            {selectedTool ? <AiToolDrawer onClose={() => setSelectedTool(undefined)} tool={selectedTool} /> : null}
        </section>
    );
}
