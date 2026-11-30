"use client";

import { type ReactNode } from "react";

import { Layers2, Plus, Settings2 } from "lucide-react";
import { Button, MessagePlugin } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";
import { ChatInputMenuRow, type ComposerMenuTone } from "./chat-input-menu-row";
import type { AiChatComposerSkill } from "./chat-input-types";

type PluginDefinition = AiChatComposerSkill & {
    icon: ReactNode;
    tone: ComposerMenuTone;
};

const PLUGINS: readonly PluginDefinition[] = [
    {
        description: "为你提供查地点、查路线、查公交、驾车和步行骑行导航等全方位地理信息服务",
        icon: <Layers2 size={17} strokeWidth={1.8} />,
        id: "plugin-map",
        kind: "map",
        label: "地图",
        tone: "blue",
    },
];

const PLUGIN_ACTIONS = [
    { icon: <Plus size={18} strokeWidth={1.8} />, label: "添加插件" },
    { icon: <Settings2 size={18} strokeWidth={1.8} />, label: "管理插件" },
] as const;

type ChatInputPluginPanelProps = {
    onSelect: (plugin: AiChatComposerSkill) => void;
    selectedKinds?: readonly AiChatComposerSkill["kind"][];
};

export function ChatInputPluginPanel({ onSelect, selectedKinds = [] }: ChatInputPluginPanelProps) {
    return (
        <div className={styles.skillPanel}>
            <div className={styles.skillScroll}>
                <section className={styles.skillSection}>
                    <div className={`${styles.skillGrid} ${styles.pluginGrid}`}>
                        {PLUGINS.map((plugin) => (
                            <ChatInputMenuRow
                                description={plugin.description}
                                icon={plugin.icon}
                                key={plugin.id}
                                label={plugin.label}
                                onSelect={() =>
                                    onSelect({
                                        description: plugin.description,
                                        id: plugin.id,
                                        kind: plugin.kind,
                                        label: plugin.label,
                                    })
                                }
                                selected={selectedKinds.includes(plugin.kind)}
                                tone={plugin.tone}
                            />
                        ))}
                    </div>
                </section>

                <div className={styles.panelDivider} />

                {PLUGIN_ACTIONS.map((action) => (
                    <Button
                        className={styles.panelItem}
                        key={action.label}
                        onClick={() => void MessagePlugin.info(`${action.label}（演示）`)}
                        type="button"
                        variant="text"
                    >
                        <span className={styles.itemIcon}>{action.icon}</span>
                        <span className={styles.itemCopy}>
                            <span className={styles.itemTitle}>{action.label}</span>
                        </span>
                    </Button>
                ))}
            </div>
        </div>
    );
}
