"use client";

import { useState } from "react";

import { RadioGroup, Select, Textarea } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";

import {
    WORKSPACE_MEMORY_LAYERS,
    type WorkspaceMemoryLayer,
    memoryLayerDisplay,
    memoryTypeLabel,
} from "../composables/_library-data";
import styles from "../styles/assets-view.module.css";

type MemoryCreateDialogProps = {
    initialLayer?: WorkspaceMemoryLayer;
    onClose: () => void;
    onSubmit: (input: { content: string; layer: string; memoryType: string }) => Promise<boolean>;
};

const MEMORY_TYPE_VALUES = ["preference", "requirement", "observation", "process", "fact", "policy"] as const;

export function MemoryCreateDialog({ initialLayer = "L2", onClose, onSubmit }: MemoryCreateDialogProps) {
    const [content, setContent] = useState("");
    const [layer, setLayer] = useState<WorkspaceMemoryLayer>(initialLayer);
    const [memoryType, setMemoryType] = useState("preference");
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);

    const handleConfirm = async () => {
        const nextContent = content.trim();

        if (!nextContent) {
            setError("请填写记忆内容。");
            return;
        }

        setPending(true);
        setError(null);
        const saved = await onSubmit({ content: nextContent, layer, memoryType });
        setPending(false);

        if (saved) {
            onClose();
        }
    };

    return (
        <GlobalDialog
            confirmLoading={pending}
            confirmText="添加记忆"
            onClose={onClose}
            onConfirm={() => void handleConfirm()}
            open
            title="手动添加记忆"
            width={620}
        >
            <div className={styles.formStack}>
                <label className={styles.formField}>
                    <span>记忆内容</span>
                    <Textarea
                        autosize={{ maxRows: 8, minRows: 4 }}
                        maxlength={600}
                        onChange={(value) => setContent(String(value))}
                        placeholder="例如：用户在设计海报时，倾向于使用大字报排版和强烈的对比色（置信度 92%）。"
                        value={content}
                    />
                </label>
                <label className={styles.formField}>
                    <span>记忆分类</span>
                    <Select
                        onChange={(value) => setMemoryType(String(value))}
                        options={MEMORY_TYPE_VALUES.map((value) => ({
                            label: memoryTypeLabel(value),
                            value,
                        }))}
                        value={memoryType}
                    />
                </label>
                <div className={styles.formField}>
                    <span>记忆层级</span>
                    <RadioGroup
                        className={styles.choiceGrid}
                        onChange={(value) => setLayer(value as WorkspaceMemoryLayer)}
                        options={WORKSPACE_MEMORY_LAYERS.map((value) => {
                            const display = memoryLayerDisplay(value);

                            return {
                                label: (
                                    <span className={styles.choiceLabel}>
                                        <strong>{display.label}</strong>
                                        <span>{display.description}</span>
                                    </span>
                                ),
                                value,
                            };
                        })}
                        theme="button"
                        value={layer}
                        variant="outline"
                    />
                </div>
                {error ? <p className={styles.formError}>{error}</p> : null}
            </div>
        </GlobalDialog>
    );
}
