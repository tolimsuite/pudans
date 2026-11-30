"use client";

import { type ReactNode, useEffect, useState } from "react";

import {
    CalendarDays,
    ClipboardCheck,
    Cloud,
    Database,
    FileText,
    Layers2,
    ListChecks,
    MessageCircleQuestion,
    Music2,
    Podcast,
    Presentation,
    Search,
    SquarePen,
    Table2,
    Target,
} from "lucide-react";
import { Button, Empty, Input, MessagePlugin } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";
import { ChatInputMenuRow, type ComposerMenuTone } from "./chat-input-menu-row";
import type { AiChatComposerSkill } from "./chat-input-types";

type SkillDefinition = AiChatComposerSkill & {
    comingSoon?: boolean;
    icon: ReactNode;
    quick?: boolean;
    tone: ComposerMenuTone;
};

type SkillAction = {
    description?: string;
    icon: ReactNode;
    label: string;
};

const SKILL_ACTIONS: readonly SkillAction[] = [
    {
        icon: <Layers2 size={17} strokeWidth={1.8} />,
        label: "技能管理",
    },
    {
        description: "描述你的任务，执行前会先输出计划",
        icon: <ListChecks size={17} strokeWidth={1.8} />,
        label: "计划",
    },
    {
        description: "描述你的目标，成果定义越清晰效果越好",
        icon: <Target size={17} strokeWidth={1.8} />,
        label: "目标",
    },
    {
        description: "在无限画布中自由创建图片与视频",
        icon: <SquarePen size={17} strokeWidth={1.8} />,
        label: "创建画布",
    },
    {
        description: "发送有关此聊天的反馈",
        icon: <MessageCircleQuestion size={17} strokeWidth={1.8} />,
        label: "反馈",
    },
];

const SKILLS: readonly SkillDefinition[] = [
    {
        icon: <Music2 size={17} strokeWidth={1.8} />,
        id: "music-generation",
        kind: "music-generation",
        label: "音乐生成",
        quick: true,
        tone: "purple",
    },
    {
        icon: <Presentation size={17} strokeWidth={1.8} />,
        id: "ppt-generation",
        kind: "ppt",
        label: "PPT 生成",
        quick: true,
        tone: "red",
    },
    {
        icon: <Table2 size={17} strokeWidth={1.8} />,
        id: "ai-table",
        kind: "ai-table",
        label: "AI 表格",
        quick: true,
        tone: "blue",
    },
    {
        description: "把主题或文稿生成双人对谈播客，可选音色、时长和节目风格",
        icon: <Podcast size={17} strokeWidth={1.8} />,
        id: "ai-podcast",
        kind: "podcast",
        label: "AI 播客",
        tone: "purple",
    },
    {
        description: "为你提供查地点、查路线、查公交、驾车和步行骑行导航等全方位地理信息服务",
        icon: <Layers2 size={17} strokeWidth={1.8} />,
        id: "map",
        kind: "map",
        label: "地图",
        tone: "amber",
    },
    {
        description: "帮你查看和编辑文档中的画板，支持把架构、流程、关系绘制成图形",
        icon: <Layers2 size={17} strokeWidth={1.8} />,
        id: "board",
        kind: "board",
        label: "画板",
        tone: "purple",
    },
    {
        description: "帮你创建、上传、查看和编辑 Markdown 文件",
        icon: <FileText size={17} strokeWidth={1.8} />,
        id: "markdown-notes",
        kind: "markdown-notes",
        label: "Markdown 笔记",
        tone: "orange",
    },
    {
        description: "帮你在知识库里查找、整理文档，管理空间和成员",
        icon: <Database size={17} strokeWidth={1.8} />,
        id: "knowledge-base",
        kind: "knowledge-base",
        label: "知识库",
        tone: "blue",
    },
    {
        description: "帮你管理飞书任务，可创建待办任务、查看和更新任务状态",
        icon: <ClipboardCheck size={17} strokeWidth={1.8} />,
        id: "tasks",
        kind: "tasks",
        label: "任务",
        tone: "amber",
    },
    {
        comingSoon: true,
        description: "帮你撰写、编辑、排版和优化云文档",
        icon: <Cloud size={17} strokeWidth={1.8} />,
        id: "cloud-docs",
        kind: "cloud-docs",
        label: "云文档",
        tone: "green",
    },
    {
        comingSoon: true,
        description: "帮你生成、编辑和美化 PPT",
        icon: <Presentation size={17} strokeWidth={1.8} />,
        id: "ppt",
        kind: "ppt",
        label: "PPT",
        tone: "red",
    },
    {
        comingSoon: true,
        description: "帮你查询会议纪要、妙记与产物",
        icon: <CalendarDays size={17} strokeWidth={1.8} />,
        id: "meetings",
        kind: "meetings",
        label: "会议",
        tone: "teal",
    },
    {
        comingSoon: true,
        description: "帮你搭建和管理多维表格，支持记录读写、报表计算和图表分析",
        icon: <Table2 size={17} strokeWidth={1.8} />,
        id: "bitable",
        kind: "bitable",
        label: "多维表格",
        tone: "teal",
    },
];

const SHORTCUT_SKILLS = SKILLS.filter((skill) => !skill.comingSoon);
const SKILL_SHORTCUTS = new Map(SHORTCUT_SKILLS.map((skill, index) => [skill.id, index + 1]));
const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
const SHORTCUT_MODIFIER = IS_MAC ? "⌘" : "Ctrl";

type ChatInputSkillPanelProps = {
    onSelect: (skill: AiChatComposerSkill) => void;
    selectedKinds?: readonly AiChatComposerSkill["kind"][];
    showActions?: boolean;
};

function matchesQuery(skill: SkillDefinition, query: string): boolean {
    const normalizedQuery = query.trim().toLocaleLowerCase();

    if (!normalizedQuery) {
        return true;
    }

    return `${skill.label} ${skill.description ?? ""}`.toLocaleLowerCase().includes(normalizedQuery);
}

export function ChatInputSkillPanel({ onSelect, selectedKinds = [], showActions = false }: ChatInputSkillPanelProps) {
    const [query, setQuery] = useState("");
    const visibleSkills = SKILLS.filter((skill) => matchesQuery(skill, query));
    const quickSkills = visibleSkills.filter((skill) => skill.quick);
    const normalSkills = visibleSkills.filter((skill) => !skill.quick);
    const selectSkill = (skill: SkillDefinition) => {
        if (skill.comingSoon) {
            void MessagePlugin.info(`${skill.label}即将上线`);

            return;
        }

        onSelect({ description: skill.description, id: skill.id, kind: skill.kind, label: skill.label });
        setQuery("");
    };

    useEffect(() => {
        const selectByShortcut = (event: KeyboardEvent) => {
            if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
                return;
            }

            const index = Number.parseInt(event.key, 10);

            if (!Number.isInteger(index) || index < 1 || index > 9) {
                return;
            }

            const skill = SHORTCUT_SKILLS[index - 1];

            if (!skill) {
                return;
            }

            event.preventDefault();
            onSelect({ description: skill.description, id: skill.id, kind: skill.kind, label: skill.label });
            setQuery("");
        };

        window.addEventListener("keydown", selectByShortcut);

        return () => window.removeEventListener("keydown", selectByShortcut);
    }, [onSelect]);

    return (
        <div className={styles.skillPanel}>
            {showActions ? null : (
                <div className={styles.skillSearch}>
                    <Search aria-hidden className={styles.skillSearchIcon} size={16} strokeWidth={1.8} />
                    <Input onChange={(value) => setQuery(String(value))} placeholder="搜索技能..." value={query} />
                </div>
            )}

            <div className={styles.skillScroll}>
                {showActions ? (
                    <section className={styles.skillSection}>
                        <div className={`${styles.skillGrid} ${styles.skillGridWide}`}>
                            {SKILL_ACTIONS.map((action) => (
                                <ChatInputMenuRow
                                    description={action.description}
                                    icon={action.icon}
                                    key={action.label}
                                    label={action.label}
                                    onSelect={() => void MessagePlugin.info(`${action.label}（演示）`)}
                                />
                            ))}
                        </div>
                    </section>
                ) : null}

                {!showActions && quickSkills.length > 0 ? (
                    <section className={styles.skillSection}>
                        <span className={styles.sectionLabel}>快捷功能 ({quickSkills.length})</span>
                        <div className={styles.quickGrid}>
                            {quickSkills.map((skill) => (
                                <Button
                                    aria-disabled={skill.comingSoon || undefined}
                                    className={styles.quickCard}
                                    key={skill.id}
                                    onClick={() => selectSkill(skill)}
                                    type="button"
                                    variant="text"
                                >
                                    <span className={`${styles.skillIcon} ${styles.skillIconQuick}`}>{skill.icon}</span>
                                    <span className={styles.quickCardCopy}>
                                        <span className={styles.skillTitle}>{skill.label}</span>
                                        <span className={styles.quickCardHint}>立即开始创作</span>
                                    </span>
                                    {skill.comingSoon ? (
                                        <span className={styles.skillComingSoon}>即将上线</span>
                                    ) : (
                                        <span aria-hidden className={styles.skillShortcut}>
                                            {SHORTCUT_MODIFIER} {SKILL_SHORTCUTS.get(skill.id)}
                                        </span>
                                    )}
                                </Button>
                            ))}
                        </div>
                    </section>
                ) : null}

                {normalSkills.length > 0 ? (
                    <section className={styles.skillSection}>
                        <span className={styles.sectionLabel}>技能 ({normalSkills.length})</span>
                        <div className={`${styles.skillGrid} ${showActions ? styles.skillGridWide : ""}`}>
                            {normalSkills.map((skill) => (
                                <ChatInputMenuRow
                                    ariaDisabled={skill.comingSoon}
                                    description={skill.description}
                                    icon={skill.icon}
                                    key={skill.id}
                                    label={skill.label}
                                    onSelect={() => selectSkill(skill)}
                                    selected={selectedKinds.includes(skill.kind)}
                                    tone={skill.tone}
                                    trailing={
                                        skill.comingSoon ? (
                                            <span className={styles.skillComingSoon}>即将上线</span>
                                        ) : !showActions && SKILL_SHORTCUTS.get(skill.id)! <= 9 ? (
                                            <span aria-hidden className={styles.skillShortcut}>
                                                {SHORTCUT_MODIFIER} {SKILL_SHORTCUTS.get(skill.id)}
                                            </span>
                                        ) : undefined
                                    }
                                />
                            ))}
                        </div>
                    </section>
                ) : null}

                {visibleSkills.length === 0 ? (
                    <Empty className={styles.skillEmpty} description="没有找到相关技能" />
                ) : null}
            </div>
        </div>
    );
}
