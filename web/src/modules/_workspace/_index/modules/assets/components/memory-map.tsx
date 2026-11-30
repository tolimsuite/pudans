import { AddIcon, LinkIcon } from "tdesign-icons-react";
import { Button, Steps, Tag } from "tdesign-react";

import { formatCount } from "@/modules/_workspace/_console/composables/_format";

import {
    WORKSPACE_MEMORY_LAYERS,
    type WorkspaceMemory,
    type WorkspaceMemoryLayer,
    type WorkspaceMemoryLayerFilter,
    memoryLayerDisplay,
} from "../composables/_library-data";
import styles from "../styles/assets-view.module.css";
import { MemoryCard } from "./memory-card";

type MemoryMapProps = {
    memories: WorkspaceMemory[];
    onCreate: (layer: WorkspaceMemoryLayer) => void;
    onDelete: (memory: WorkspaceMemory) => void;
    onEdit: (memory: WorkspaceMemory) => void;
    onLayerChange: (layer: WorkspaceMemoryLayerFilter) => void;
    onOpen: (memory: WorkspaceMemory) => void;
    visibleLayer: WorkspaceMemoryLayerFilter;
};

const EMPTY_LANE_HINT: Record<WorkspaceMemoryLayer, string> = {
    L1: "跨工作区沉淀的偏好会在后续对话中自动补全。",
    L2: "当前工作区反复出现的习惯会在这里持续聚合。",
    L3: "单次任务的临时上下文会在任务结束后自然淡出。",
};

// 记忆按层级组成流转链路，筛选时只保留目标层级。
export function MemoryMap({
    memories,
    onCreate,
    onDelete,
    onEdit,
    onLayerChange,
    onOpen,
    visibleLayer,
}: MemoryMapProps) {
    const layers = visibleLayer === "all" ? WORKSPACE_MEMORY_LAYERS : [visibleLayer];
    const lanes = layers.map((layer) => ({
        items: memories.filter((memory) => memory.layer === layer),
        layer,
    }));
    const visibleTotal = lanes.reduce((sum, lane) => sum + lane.items.length, 0);
    const counts = WORKSPACE_MEMORY_LAYERS.map((layer) => memories.filter((memory) => memory.layer === layer).length);
    const steps = WORKSPACE_MEMORY_LAYERS.map((layer, index) => {
        const display = memoryLayerDisplay(layer);

        return {
            content: <span className={styles.memoryStepDesc}>{display.title}</span>,
            title: (
                <span className={styles.memoryStepTitle}>
                    <Tag size="small" theme={display.theme} variant="light">
                        {display.label}
                    </Tag>
                    <span className={styles.memoryStepCount}>{formatCount(counts[index])}</span>
                </span>
            ),
            value: layer,
        };
    });

    return (
        <section aria-label="工作区记忆图谱" className={styles.memoryFlow}>
            <header className={styles.memoryFlowHead}>
                <div className={styles.memoryFlowTitleGroup}>
                    <span className={styles.memoryFlowTitle}>
                        <LinkIcon aria-hidden size={16} />
                        工作区记忆图谱
                    </span>
                    <span className={styles.memoryFlowMeta}>{formatCount(visibleTotal)} 个记忆节点</span>
                </div>
                <Tag size="small" theme="primary" variant="light">
                    {visibleLayer === "all" ? "L1 → L2 → L3 自动关联" : `${visibleLayer} 层级聚焦`}
                </Tag>
            </header>

            <div className={styles.memoryFlowBody}>
                <aside aria-label="记忆层级导航" className={styles.memoryFlowNav}>
                    <span className={styles.memoryFlowNavTitle}>层级脉络</span>
                    <Steps
                        className={styles.memoryFlowSteps}
                        current={visibleLayer === "all" ? "FINISH" : visibleLayer}
                        layout="vertical"
                        onChange={(value) => {
                            if (value === "L1" || value === "L2" || value === "L3") {
                                onLayerChange(value);
                            }
                        }}
                        options={steps}
                        separator="line"
                        theme="dot"
                    />
                </aside>

                <div className={styles.memoryFlowLanes}>
                    {lanes.map(({ items, layer }) => {
                        const display = memoryLayerDisplay(layer);

                        return (
                            <section
                                aria-label={`${display.label} ${display.title}`}
                                className={styles.memoryTier}
                                data-layer={layer}
                                key={layer}
                            >
                                <header className={styles.memoryTierHead}>
                                    <div className={styles.memoryTierCopy}>
                                        <Tag size="small" theme={display.theme} variant="light">
                                            {display.label}
                                        </Tag>
                                        <span className={styles.memoryTierTitle}>{display.title}</span>
                                        <span className={styles.memoryTierCount}>{formatCount(items.length)}</span>
                                    </div>
                                    <p className={styles.memoryTierDesc}>{display.description}</p>
                                </header>
                                {items.length > 0 ? (
                                    <div className={styles.memoryTierGrid}>
                                        {items.map((memory) => (
                                            <MemoryCard
                                                key={memory.id}
                                                memory={memory}
                                                onDelete={onDelete}
                                                onEdit={onEdit}
                                                onOpen={onOpen}
                                            />
                                        ))}
                                    </div>
                                ) : (
                                    <div className={styles.memoryTierEmpty}>
                                        <div className={styles.memoryTierEmptyCopy}>
                                            <strong>这里还没有 {layer} 记忆</strong>
                                            <span>{EMPTY_LANE_HINT[layer]}</span>
                                        </div>
                                        <Button
                                            icon={<AddIcon />}
                                            onClick={() => onCreate(layer)}
                                            size="small"
                                            variant="outline"
                                        >
                                            添加 {layer} 记忆
                                        </Button>
                                    </div>
                                )}
                            </section>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
