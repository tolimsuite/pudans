"use client";

import { Upload } from "lucide-react";
import { Button } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";
import type { AiChatComposerAddAction } from "./chat-input-types";

type ChatInputAddPanelProps = {
    onSelect: (action: AiChatComposerAddAction) => void;
};

export function ChatInputAddPanel({ onSelect }: ChatInputAddPanelProps) {
    return (
        <div className={styles.addPanel}>
            <div className={styles.addScroll}>
                <span className={styles.sectionLabel}>添加</span>
                <Button className={styles.panelItem} onClick={() => onSelect("upload")} type="button" variant="text">
                    <span className={styles.itemIcon}>
                        <Upload size={18} strokeWidth={1.8} />
                    </span>
                    <span className={styles.itemCopy}>
                        <span className={styles.itemTitle}>上传文件或图片</span>
                    </span>
                </Button>
            </div>
        </div>
    );
}
