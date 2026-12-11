"use client";

import { Upload } from "lucide-react";
import { Button } from "tdesign-react";

import { useClickOutside } from "@/hooks/ui/use-click-outside";

import styles from "../../styles/ai-chat-composer.module.css";
import type { AiChatComposerAddAction } from "./chat-input-types";

type ChatInputAddPanelProps = {
    onClose: () => void;
    onSelect: (action: AiChatComposerAddAction) => void;
};

export function ChatInputAddPanel({ onClose, onSelect }: ChatInputAddPanelProps) {
    const panelRef = useClickOutside<HTMLDivElement>((event) => {
        if (event.target instanceof Element && event.target.closest("[data-ai-chat-add-trigger]")) {
            return;
        }

        onClose();
    });

    return (
        <div className={styles.addPanel} ref={panelRef}>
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
