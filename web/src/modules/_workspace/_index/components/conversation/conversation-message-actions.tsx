"use client";

import { Ellipsis } from "lucide-react";
import { CopyIcon, RefreshIcon } from "tdesign-icons-react";
import { Button, Dropdown, type DropdownOption, MessagePlugin, Tooltip } from "tdesign-react";

import { useCopyToClipboard } from "@/hooks/ui/use-copy-to-clipboard";

import styles from "./conversation.module.css";

type ConversationMessageActionsProps = {
    canReplay?: boolean;
    onDelete?: () => void;
    onReplay?: () => void;
    text: string;
};

const MORE_OPTIONS: readonly DropdownOption[] = [{ content: "删除", theme: "error", value: "delete" }];

export function ConversationMessageActions({ canReplay, onDelete, onReplay, text }: ConversationMessageActionsProps) {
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
            <Tooltip content={copied ? "已复制" : "复制"} placement="bottom">
                <Button
                    aria-label="复制"
                    icon={<CopyIcon />}
                    onClick={handleCopy}
                    shape="square"
                    size="small"
                    variant="text"
                />
            </Tooltip>
            {canReplay && onReplay ? (
                <Tooltip content="重新生成" placement="bottom">
                    <Button
                        aria-label="重新生成"
                        icon={<RefreshIcon />}
                        onClick={onReplay}
                        shape="square"
                        size="small"
                        variant="text"
                    />
                </Tooltip>
            ) : null}
            {onDelete ? (
                <Tooltip content="更多操作" placement="bottom">
                    <span className={styles.actionTrigger}>
                        <Dropdown
                            maxColumnWidth={160}
                            minColumnWidth={140}
                            onClick={(item) => {
                                if (item.value === "delete") {
                                    onDelete();
                                }
                            }}
                            options={[...MORE_OPTIONS]}
                            placement="bottom-left"
                            popupProps={{ attach: "body" }}
                            trigger="click"
                        >
                            <Button
                                aria-label="更多操作"
                                icon={<Ellipsis size={16} strokeWidth={1.8} />}
                                shape="square"
                                size="small"
                                variant="text"
                            />
                        </Dropdown>
                    </span>
                </Tooltip>
            ) : null}
        </div>
    );
}
