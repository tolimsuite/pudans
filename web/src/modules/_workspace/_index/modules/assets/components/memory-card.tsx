import { useRef } from "react";

import {
    ArrowRightIcon,
    DeleteIcon,
    Edit1Icon,
    EllipsisIcon,
    LightbulbIcon,
    StarIcon,
    TimeIcon,
} from "tdesign-icons-react";
import { Button, Card, Dropdown, type DropdownOption, Tag } from "tdesign-react";

import { formatDateTime } from "@/modules/_workspace/_console/composables/_format";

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

type MemoryCardProps = {
    memory: WorkspaceMemory;
    onDelete: (memory: WorkspaceMemory) => void;
    onEdit: (memory: WorkspaceMemory) => void;
    onOpen: (memory: WorkspaceMemory) => void;
};

const MEMORY_MENU_OPTIONS: DropdownOption[] = [
    {
        content: "编辑记忆",
        prefixIcon: <Edit1Icon />,
        value: "edit",
    },
    {
        content: "遗忘记忆",
        prefixIcon: <DeleteIcon />,
        theme: "error",
        value: "delete",
    },
];

export function MemoryCard({ memory, onDelete, onEdit, onOpen }: MemoryCardProps) {
    const menuGuard = useRef(0);
    const summary = memory.summary?.trim();
    const content = memory.content?.trim();
    const title = summary || content || "该记忆没有内容";
    const body = content && content !== summary ? content : null;
    const layer = memoryLayerDisplay(memory.layer);
    const confidence = memoryConfidenceLabel(memory.confidence);
    const validity = memoryValidityLabel(memory);
    const evidenceCount = memory.evidence?.length ?? 0;

    return (
        <article className={styles.memoryCardShell} data-layer={memory.layer ?? "none"}>
            <Card bordered={false} bodyClassName={styles.memoryCardBody} className={styles.memoryCard}>
                <button
                    aria-label={`查看记忆详情：${title}`}
                    className={styles.memoryOpen}
                    onClick={() => {
                        if (Date.now() >= menuGuard.current) {
                            onOpen(memory);
                        }
                    }}
                    type="button"
                />

                <div className={styles.memoryCardTop}>
                    <span className={styles.memoryTypeRow}>
                        <span aria-hidden className={styles.memoryIcon}>
                            <LightbulbIcon size={17} />
                        </span>
                        <span className={styles.memoryType}>{memoryTypeLabel(memory.memoryType)}</span>
                    </span>
                    <div className={styles.memoryTags}>
                        <Tag size="small" theme={layer.theme} variant="light">
                            {layer.label}
                        </Tag>
                        {memory.status ? (
                            <Tag size="small" theme={memoryStatusTheme(memory.status)} variant="light">
                                {memoryStatusLabel(memory.status)}
                            </Tag>
                        ) : null}
                    </div>
                </div>

                <h3 className={styles.memorySummary}>{title}</h3>
                {body ? <p className={styles.memoryContent}>{body}</p> : null}

                <div className={styles.memoryMeta}>
                    {confidence ? (
                        <span>
                            <StarIcon size={13} />
                            置信度 {confidence}
                        </span>
                    ) : null}
                    <span>
                        <TimeIcon size={13} />
                        {formatDateTime(memory.updatedAt ?? memory.createdAt)}
                    </span>
                    {validity ? <span>有效期 {validity}</span> : null}
                    {evidenceCount > 0 ? <span>证据 {evidenceCount} 条</span> : null}
                </div>

                <div className={styles.memoryCardFooter}>
                    <span className={styles.memoryOpenHint}>
                        查看详情
                        <ArrowRightIcon size={12} />
                    </span>
                    <span className={styles.memoryCardMenu}>
                        <Dropdown
                            minColumnWidth={140}
                            onClick={(option) => {
                                if (option.value === "edit") {
                                    onEdit(memory);
                                }
                                if (option.value === "delete") {
                                    onDelete(memory);
                                }
                            }}
                            options={MEMORY_MENU_OPTIONS}
                            popupProps={{
                                onVisibleChange: (visible) => {
                                    menuGuard.current = visible ? Number.MAX_SAFE_INTEGER : Date.now() + 500;
                                },
                            }}
                            placement="bottom-right"
                            trigger="click"
                        >
                            <Button
                                aria-label={`管理记忆：${title}`}
                                icon={<EllipsisIcon />}
                                shape="square"
                                size="small"
                                variant="text"
                            />
                        </Dropdown>
                    </span>
                </div>
            </Card>
        </article>
    );
}
