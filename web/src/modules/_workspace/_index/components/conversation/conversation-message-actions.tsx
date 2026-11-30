"use client";

import { CopyIcon, RefreshIcon } from "tdesign-icons-react";
import { Button, MessagePlugin } from "tdesign-react";

import { useCopyToClipboard } from "@/hooks/ui/use-copy-to-clipboard";

import styles from "./conversation.module.css";

type ConversationMessageActionsProps = {
    canReplay: boolean;
    onReplay: () => void;
    text: string;
};

export function ConversationMessageActions({ canReplay, onReplay, text }: ConversationMessageActionsProps) {
    const { copied, copy } = useCopyToClipboard();

    const handleCopy = async () => {
        if (await copy(text)) {
            MessagePlugin.success("已复制");
            return;
        }
        MessagePlugin.error("复制失败，请手动选择文本复制。");
    };

    return (
        <div className={styles.messageActions}>
            <Button icon={<CopyIcon />} onClick={handleCopy} size="small" variant="text">
                {copied ? "已复制" : "复制"}
            </Button>
            {canReplay ? (
                <Button icon={<RefreshIcon />} onClick={onReplay} size="small" variant="text">
                    重新生成
                </Button>
            ) : null}
        </div>
    );
}
