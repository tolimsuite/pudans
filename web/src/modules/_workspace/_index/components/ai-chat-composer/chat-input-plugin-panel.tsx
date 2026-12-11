"use client";

import { ArrowUpRight, Plug } from "lucide-react";
import { Button, Switch } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";

export type ChatInputPluginItem = {
    description?: string;
    enabled: boolean;
    key: string;
    label: string;
};

type ChatInputPluginPanelProps = {
    items: readonly ChatInputPluginItem[];
    onAdd: () => void;
    onManage: () => void;
    onToggle: (key: string) => void;
};

export function ChatInputPluginPanel({ items, onAdd, onManage, onToggle }: ChatInputPluginPanelProps) {
    return (
        <div className={styles.addPanel}>
            <div className={styles.addScroll}>
                <span className={styles.sectionLabel}>插件 ({items.length})</span>
                {items.map((item) => (
                    <div className={styles.pluginRow} key={item.key}>
                        <span className={styles.itemIcon}>
                            <Plug size={18} strokeWidth={1.8} />
                        </span>
                        <span className={styles.pluginCopy}>
                            <span className={styles.itemTitle}>{item.label}</span>
                            {item.description ? (
                                <span className={styles.pluginDescription}>{item.description}</span>
                            ) : null}
                        </span>
                        <Switch
                            aria-label={`${item.enabled ? "停用" : "启用"}${item.label}`}
                            onChange={() => onToggle(item.key)}
                            size="small"
                            value={item.enabled}
                        />
                    </div>
                ))}

                <div className={styles.pluginFooter}>
                    <Button className={styles.pluginFooterRow} onClick={onAdd} type="button" variant="text">
                        添加插件
                        <ArrowUpRight size={14} strokeWidth={1.8} />
                    </Button>
                    <Button className={styles.pluginFooterRow} onClick={onManage} type="button" variant="text">
                        管理插件
                        <ArrowUpRight size={14} strokeWidth={1.8} />
                    </Button>
                </div>
            </div>
        </div>
    );
}
