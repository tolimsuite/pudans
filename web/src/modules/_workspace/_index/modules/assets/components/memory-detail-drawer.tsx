"use client";

import { DeleteIcon, Edit1Icon } from "tdesign-icons-react";
import { Button, Drawer, Progress, Tag } from "tdesign-react";

import { CopyableIdentifier } from "@/modules/_workspace/_console/components/copyable-identifier";
import { DescriptionGrid } from "@/modules/_workspace/_console/components/description-grid";
import { EmptyValue } from "@/modules/_workspace/_console/components/empty-value";
import { formatCount, formatDateTime } from "@/modules/_workspace/_console/composables/_format";

import {
    type WorkspaceMemory,
    memoryConfidenceLabel,
    memoryLayerDisplay,
    memoryStatusLabel,
    memoryStatusTheme,
    memoryTypeLabel,
    memoryValidityLabel,
} from "../composables/_library-data";
import styles from "../styles/assets-view.module.css";

type MemoryDetailDrawerProps = {
    memory: WorkspaceMemory;
    onClose: () => void;
    onDelete: (memory: WorkspaceMemory) => void;
    onEdit: (memory: WorkspaceMemory) => void;
};

const EVIDENCE_LABELS: Record<string, string> = {
    excerpt: "摘录",
    messageId: "消息",
    previousMemoryId: "原记忆",
    quote: "原文",
    reason: "原因",
    reviewerId: "审核人",
    sessionId: "会话",
    sourceId: "来源",
    type: "类型",
};

// 详情只展示列表快照里的真实字段，不额外请求或补造数据。
export function MemoryDetailDrawer({ memory, onClose, onDelete, onEdit }: MemoryDetailDrawerProps) {
    const layer = memoryLayerDisplay(memory.layer);
    const confidence = memoryConfidenceLabel(memory.confidence);
    const confidencePercent = confidence ? Math.min(100, Math.max(0, Number.parseInt(confidence, 10))) : null;
    const evidence = memory.evidence ?? [];
    const sourceIds = memory.sourceIds ?? [];
    const content = memory.content?.trim();
    const summary = memory.summary?.trim();
    const descriptionItems = [
        {
            label: "层级",
            value: (
                <Tag size="small" theme={layer.theme} variant="light">
                    {layer.label}
                </Tag>
            ),
        },
        { label: "分类", value: memoryTypeLabel(memory.memoryType) },
        {
            label: "状态",
            value: memory.status ? (
                <Tag size="small" theme={memoryStatusTheme(memory.status)} variant="light">
                    {memoryStatusLabel(memory.status)}
                </Tag>
            ) : (
                <EmptyValue />
            ),
        },
        { label: "有效期", value: memoryValidityLabel(memory) ?? <EmptyValue /> },
        { label: "创建时间", value: memory.createdAt ? formatDateTime(memory.createdAt) : <EmptyValue /> },
        { label: "更新时间", value: memory.updatedAt ? formatDateTime(memory.updatedAt) : <EmptyValue /> },
        {
            label: "记忆键",
            value: memory.canonicalKey ? (
                <CopyableIdentifier display={memory.canonicalKey} quiet value={memory.canonicalKey} />
            ) : (
                <EmptyValue />
            ),
        },
        { label: "记忆标识", value: <CopyableIdentifier mask value={memory.id} /> },
        {
            label: "归属账号",
            value: memory.ownerId ? <CopyableIdentifier mask value={memory.ownerId} /> : <EmptyValue />,
        },
        {
            label: "工作区",
            value: memory.workspaceId ? <CopyableIdentifier mask value={memory.workspaceId} /> : <EmptyValue />,
        },
        ...(memory.supersededBy
            ? [{ label: "替代记忆", value: <CopyableIdentifier mask value={memory.supersededBy} /> }]
            : []),
    ];

    return (
        <Drawer
            attach="body"
            closeBtn
            destroyOnClose
            footer={
                <div className={styles.memoryDetailFooter}>
                    <Button icon={<Edit1Icon />} onClick={() => onEdit(memory)} theme="primary" variant="outline">
                        编辑记忆
                    </Button>
                    <Button icon={<DeleteIcon />} onClick={() => onDelete(memory)} theme="danger" variant="outline">
                        遗忘记忆
                    </Button>
                </div>
            }
            header="记忆详情"
            onClose={onClose}
            size="min(620px, 100vw)"
            visible
        >
            <div className={styles.memoryDetail}>
                <section className={styles.memoryDetailHero} data-layer={memory.layer ?? "none"}>
                    <div className={styles.memoryDetailTags}>
                        <Tag theme={layer.theme} variant="light">
                            {layer.label}
                        </Tag>
                        {memory.memoryType ? <Tag variant="light">{memoryTypeLabel(memory.memoryType)}</Tag> : null}
                        {memory.status ? (
                            <Tag theme={memoryStatusTheme(memory.status)} variant="light">
                                {memoryStatusLabel(memory.status)}
                            </Tag>
                        ) : null}
                    </div>
                    <h2 className={styles.memoryDetailTitle}>{summary || "未命名记忆"}</h2>
                    <p className={styles.memoryDetailCaption}>最后更新于 {formatDateTime(memory.updatedAt)}</p>
                </section>

                {confidencePercent !== null ? (
                    <section className={styles.memoryConfidence}>
                        <div className={styles.memoryConfidenceHead}>
                            <span>AI 置信度</span>
                            <span>{confidence}</span>
                        </div>
                        <Progress label={false} percentage={confidencePercent} theme="line" />
                    </section>
                ) : null}

                <section className={styles.memoryDetailSection}>
                    <div className={styles.memoryDetailSectionHead}>
                        <span>记忆内容</span>
                    </div>
                    <p className={styles.memoryDetailContent}>{content || summary || <EmptyValue />}</p>
                </section>

                <section className={styles.memoryDetailSection}>
                    <div className={styles.memoryDetailSectionHead}>
                        <span>属性</span>
                    </div>
                    <DescriptionGrid columns={2} items={descriptionItems} />
                </section>

                <section className={styles.memoryDetailSection}>
                    <div className={styles.memoryDetailSectionHead}>
                        <span>来源证据</span>
                        <span className={styles.memoryDetailSectionMeta}>{formatCount(evidence.length)} 条</span>
                    </div>
                    {evidence.length > 0 ? (
                        <div className={styles.memoryEvidenceList}>
                            {evidence.map((item, index) => (
                                <div className={styles.memoryEvidenceItem} key={`${memory.id}:evidence:${index}`}>
                                    <span className={styles.memoryEvidenceIndex}>#{index + 1}</span>
                                    <div className={styles.memoryEvidenceFields}>
                                        {Object.entries(item).map(([key, value]) => (
                                            <span className={styles.memoryEvidenceField} key={key}>
                                                <span className={styles.memoryEvidenceLabel}>
                                                    {EVIDENCE_LABELS[key] ?? key}
                                                </span>
                                                <span className={styles.memoryEvidenceValue}>
                                                    {evidenceValue(value)}
                                                </span>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <EmptyValue text="暂无来源证据" />
                    )}
                </section>

                <section className={styles.memoryDetailSection}>
                    <div className={styles.memoryDetailSectionHead}>
                        <span>来源标识</span>
                        <span className={styles.memoryDetailSectionMeta}>{formatCount(sourceIds.length)} 个</span>
                    </div>
                    {sourceIds.length > 0 ? (
                        <div className={styles.memorySourceList}>
                            {sourceIds.map((sourceId) => (
                                <CopyableIdentifier key={sourceId} mask value={sourceId} />
                            ))}
                        </div>
                    ) : (
                        <EmptyValue text="暂无来源标识" />
                    )}
                </section>
            </div>
        </Drawer>
    );
}

function evidenceValue(value: unknown): string {
    if (typeof value === "string") {
        return value;
    }
    if (typeof value === "number" || typeof value === "boolean") {
        return String(value);
    }
    if (value === null || value === undefined) {
        return "未填写";
    }

    return JSON.stringify(value) ?? "未填写";
}
