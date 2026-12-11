"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";

import {
    AudioLines,
    CalendarCheck,
    ClipboardList,
    FileText,
    Image,
    Languages,
    PenLine,
    Presentation,
    Search,
    Sparkles,
    SquarePlay,
    Table,
} from "lucide-react";
import { Empty, Input } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";
import { ChatInputMenuRow, type ComposerMenuTone } from "./chat-input-menu-row";
import type { AiChatComposerSkill } from "./chat-input-types";

type SkillVisual = {
    icon: ReactNode;
    tone: ComposerMenuTone;
};

const SKILL_VISUALS: Record<string, SkillVisual> = {
    audio: { icon: <AudioLines size={17} strokeWidth={1.8} />, tone: "orange" },
    document: { icon: <FileText size={17} strokeWidth={1.8} />, tone: "cyan" },
    image: { icon: <Image size={17} strokeWidth={1.8} />, tone: "blue" },
    meeting: { icon: <ClipboardList size={17} strokeWidth={1.8} />, tone: "red" },
    ppt: { icon: <Presentation size={17} strokeWidth={1.8} />, tone: "amber" },
    table: { icon: <Table size={17} strokeWidth={1.8} />, tone: "green" },
    translate: { icon: <Languages size={17} strokeWidth={1.8} />, tone: "green" },
    video: { icon: <SquarePlay size={17} strokeWidth={1.8} />, tone: "purple" },
    weekly: { icon: <CalendarCheck size={17} strokeWidth={1.8} />, tone: "amber" },
    writing: { icon: <PenLine size={17} strokeWidth={1.8} />, tone: "teal" },
};

const DEFAULT_VISUAL: SkillVisual = {
    icon: <Sparkles size={17} strokeWidth={1.8} />,
    tone: "cyan",
};

const SKILL_GROUPS = [
    { key: "shortcut", label: "快捷功能" },
    { key: "skill", label: "技能" },
] as const;

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
const SHORTCUT_MODIFIER = IS_MAC ? "⌘" : "Ctrl";

type ChatInputSkillPanelProps = {
    enabledCapabilities: ReadonlySet<string>;
    error?: boolean;
    loading?: boolean;
    onSelect: (skill: AiChatComposerSkill) => void;
    selectedSkillKey?: string;
    skills: readonly AiChatComposerSkill[];
};

// 目录缺省能力键时按技能类型回退，文档与提示词技能都依赖对话能力。
function capabilityKeyForSkill(skill: AiChatComposerSkill): string {
    if (skill.capability) {
        return skill.capability;
    }
    if (skill.kind === "document" || skill.kind === "skill") {
        return "chat";
    }
    if (skill.kind === "podcast") {
        return "audio";
    }

    return skill.kind;
}

function skillGroup(skill: AiChatComposerSkill): (typeof SKILL_GROUPS)[number]["key"] {
    return skill.group === "shortcut" ? "shortcut" : "skill";
}

function matchesQuery(skill: AiChatComposerSkill, query: string): boolean {
    const normalizedQuery = query.trim().toLocaleLowerCase();

    if (!normalizedQuery) {
        return true;
    }

    return `${skill.label} ${skill.description ?? ""}`.toLocaleLowerCase().includes(normalizedQuery);
}

export function ChatInputSkillPanel({
    enabledCapabilities,
    error = false,
    loading = false,
    onSelect,
    selectedSkillKey,
    skills,
}: ChatInputSkillPanelProps) {
    const [query, setQuery] = useState("");
    const visibleSkills = useMemo(
        () =>
            skills.filter(
                (skill) => enabledCapabilities.has(capabilityKeyForSkill(skill)) && matchesQuery(skill, query),
            ),
        [enabledCapabilities, query, skills],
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
            onSelect(skill);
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
                {SKILL_GROUPS.map((group) => {
                    const groupSkills = visibleSkills.filter((skill) => skillGroup(skill) === group.key);

                    if (groupSkills.length === 0) {
                        return null;
                    }

                    return (
                        <section className={styles.skillSection} key={group.key}>
                            <span className={styles.sectionLabel}>
                                {group.label} ({groupSkills.length})
                            </span>
                            <div className={styles.skillGrid}>
                                {groupSkills.map((skill) => {
                                    const visual = SKILL_VISUALS[skill.id] ?? DEFAULT_VISUAL;

                                    return (
                                        <ChatInputMenuRow
                                            description={skill.description}
                                            icon={visual.icon}
                                            key={skill.id}
                                            label={skill.label}
                                            onSelect={() => onSelect(skill)}
                                            selected={(skill.skillId ?? skill.kind) === selectedSkillKey}
                                            tone={visual.tone}
                                            trailing={
                                                visibleSkills.indexOf(skill) < 9 ? (
                                                    <span aria-hidden className={styles.skillShortcut}>
                                                        {SHORTCUT_MODIFIER} {visibleSkills.indexOf(skill) + 1}
                                                    </span>
                                                ) : undefined
                                            }
                                        />
                                    );
                                })}
                            </div>
                        </section>
                    );
                })}

                {visibleSkills.length === 0 ? (
                    <Empty
                        className={styles.skillEmpty}
                        description={
                            loading ? "正在加载技能..." : error ? "技能目录加载失败，请稍后重试" : "没有找到相关技能"
                        }
                    />
                ) : null}
            </div>
        </div>
    );
}
