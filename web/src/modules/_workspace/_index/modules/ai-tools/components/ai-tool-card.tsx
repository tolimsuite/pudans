"use client";

import { Button, Card, Tag } from "tdesign-react";

import type { AiToolDefinition } from "../composables/_tool-catalog";
import styles from "../styles/ai-tools.module.css";
import { AiToolIcon } from "./ai-tool-icon";

type AiToolCardProps = {
    onSelect: () => void;
    tool: AiToolDefinition;
};

export function AiToolCard({ onSelect, tool }: AiToolCardProps) {
    const available = tool.enabled && tool.models.length > 0;
    const modelLabels = [...new Set(tool.models.map((model) => model.label?.trim() || model.logicalId || model.id))];
    const visibleModels = modelLabels.slice(0, 2);
    const extraModelCount = modelLabels.length - visibleModels.length;
    const statusText = !tool.enabled ? "能力已停用" : tool.models.length === 0 ? "暂无可用模型" : null;

    return (
        <div className={`${styles.cardShell} ${available ? "" : styles.cardDisabled}`}>
            <Card
                bodyClassName={styles.cardBody}
                className={styles.card}
                footer={
                    statusText ? (
                        <span className={styles.footerStatus}>{statusText}</span>
                    ) : (
                        <div className={styles.models} title={`支持：${modelLabels.join("、")}`}>
                            <span className={styles.modelsLabel}>支持：</span>
                            {visibleModels.map((label) => (
                                <Tag className={styles.modelTag} key={label} size="small" variant="light">
                                    {label}
                                </Tag>
                            ))}
                            {extraModelCount > 0 ? <span className={styles.modelMore}>+{extraModelCount}</span> : null}
                        </div>
                    )
                }
                footerClassName={styles.cardFooter}
            >
                {tool.badge ? (
                    <Tag
                        className={styles.badge}
                        size="small"
                        theme={tool.badge === "HOT" ? "danger" : "success"}
                        variant="light"
                    >
                        {tool.badge}
                    </Tag>
                ) : null}
                <div className={styles.body}>
                    <span aria-hidden className={`${styles.icon} ${available ? "" : styles.iconDisabled}`}>
                        <AiToolIcon size={20} toolKey={tool.key} />
                    </span>
                    <div className={styles.text}>
                        <div className={styles.titleRow}>
                            <span className={styles.cardTitle} title={tool.label}>
                                {tool.label}
                            </span>
                            <Tag className={styles.keyTag} size="small" variant="outline">
                                {tool.key}
                            </Tag>
                        </div>
                        <span className={styles.description}>{tool.description}</span>
                    </div>
                </div>
            </Card>
            <Button
                aria-label={`${tool.label}：打开参数配置`}
                className={styles.overlay}
                disabled={!available}
                onClick={onSelect}
                title={statusText ?? undefined}
                variant="text"
            />
        </div>
    );
}
