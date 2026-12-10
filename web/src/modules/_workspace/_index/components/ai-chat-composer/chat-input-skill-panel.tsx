"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";

import { FileText, Image, Search, SquarePlay } from "lucide-react";
import { Empty, Input } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";
import { ChatInputMenuRow, type ComposerMenuTone } from "./chat-input-menu-row";
import type { AiChatComposerSkill } from "./chat-input-types";

type SkillDefinition = AiChatComposerSkill & {
    icon: ReactNode;
    tone: ComposerMenuTone;
};

const SKILLS: readonly SkillDefinition[] = [
    {
        description: "输入描述生成 Markdown 文档，可直接下载",
        icon: <FileText size={17} strokeWidth={1.8} />,
        id: "document",
        kind: "document",
        label: "云文档",
        tone: "cyan",
    },
    {
        description: "输入描述生成图片，可选比例、尺寸和数量",
        icon: <Image size={17} strokeWidth={1.8} />,
        id: "image",
        kind: "image",
        label: "图片生成",
        tone: "blue",
    },
    {
        description: "输入描述生成视频，可选分辨率、比例和时长",
        icon: <SquarePlay size={17} strokeWidth={1.8} />,
        id: "video",
        kind: "video",
        label: "视频生成",
        tone: "purple",
    },
];

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
const SHORTCUT_MODIFIER = IS_MAC ? "⌘" : "Ctrl";

type ChatInputSkillPanelProps = {
    enabledCapabilities: ReadonlySet<string>;
    onSelect: (skill: AiChatComposerSkill) => void;
    selectedKinds?: readonly AiChatComposerSkill["kind"][];
};

// 文档技能依赖对话能力，与生成类技能的能力键不同。
function capabilityKeyForSkill(kind: AiChatComposerSkill["kind"]): string {
    return kind === "document" ? "chat" : kind;
}

function matchesQuery(skill: SkillDefinition, query: string): boolean {
    const normalizedQuery = query.trim().toLocaleLowerCase();

    if (!normalizedQuery) {
        return true;
    }

    return `${skill.label} ${skill.description ?? ""}`.toLocaleLowerCase().includes(normalizedQuery);
}

export function ChatInputSkillPanel({ enabledCapabilities, onSelect, selectedKinds = [] }: ChatInputSkillPanelProps) {
    const [query, setQuery] = useState("");
    const visibleSkills = useMemo(
        () => SKILLS.filter((skill) => enabledCapabilities.has(capabilityKeyForSkill(skill.kind)) && matchesQuery(skill, query)),
        [enabledCapabilities, query],
    );

    useEffect(() => {
        const selectByShortcut = (event: KeyboardEvent) => {
            if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
                return;
            }

            const index = Number.parseInt(event.key, 10);

            if (!Number.isInteger(index) || index < 1 || index > visibleSkills.length) {
                return;
            }

            const skill = visibleSkills[index - 1];

            if (!skill) {
                return;
            }

            event.preventDefault();
            onSelect({ description: skill.description, id: skill.id, kind: skill.kind, label: skill.label });
            setQuery("");
        };

        window.addEventListener("keydown", selectByShortcut);

        return () => window.removeEventListener("keydown", selectByShortcut);
    }, [onSelect, visibleSkills]);

    return (
        <div className={styles.skillPanel}>
            <div className={styles.skillSearch}>
                <Search aria-hidden className={styles.skillSearchIcon} size={16} strokeWidth={1.8} />
                <Input onChange={(value) => setQuery(String(value))} placeholder="搜索技能..." value={query} />
            </div>

            <div className={styles.skillScroll}>
                <section className={styles.skillSection}>
                    <span className={styles.sectionLabel}>技能 ({visibleSkills.length})</span>
                    <div className={styles.skillGrid}>
                        {visibleSkills.map((skill) => (
                            <ChatInputMenuRow
                                description={skill.description}
                                icon={skill.icon}
                                key={skill.id}
                                label={skill.label}
                                onSelect={() =>
                                    onSelect({
                                        description: skill.description,
                                        id: skill.id,
                                        kind: skill.kind,
                                        label: skill.label,
                                    })
                                }
                                selected={selectedKinds.includes(skill.kind)}
                                tone={skill.tone}
                                trailing={
                                    visibleSkills.indexOf(skill) < 9 ? (
                                        <span aria-hidden className={styles.skillShortcut}>
                                            {SHORTCUT_MODIFIER} {visibleSkills.indexOf(skill) + 1}
                                        </span>
                                    ) : undefined
                                }
                            />
                        ))}
                    </div>
                </section>

                {visibleSkills.length === 0 ? (
                    <Empty className={styles.skillEmpty} description="没有找到相关技能" />
                ) : null}
            </div>
        </div>
    );
}
