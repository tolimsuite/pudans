"use client";

import { useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "tdesign-react";

import { useClickOutside } from "@/hooks/ui/use-click-outside";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";

import {
    CONVERSATION_PROJECTS_QUERY_KEY,
    type ConversationProject,
    listMyConversationProjects,
} from "../../composables/_conversation";
import styles from "../../styles/ai-chat-composer.module.css";
import { ConversationProjectDialog } from "../conversation/conversation-project-dialog";

type ChatInputProjectPanelProps = {
    activeProjectId?: string;
    onClose: () => void;
    onProjectCreated?: (project: ConversationProject) => void;
    onSelectProject?: (project: ConversationProject) => void;
};

export function ChatInputProjectPanel({
    activeProjectId,
    onClose,
    onProjectCreated,
    onSelectProject,
}: ChatInputProjectPanelProps) {
    const [dialogOpen, setDialogOpen] = useState(false);
    const projectsQuery = useQuery({
        queryFn: () => listMyConversationProjects(100),
        queryKey: CONVERSATION_PROJECTS_QUERY_KEY,
    });
    const projects = projectsQuery.data ?? [];
    const menuRef = useClickOutside<HTMLDivElement>((event) => {
        if (event.target instanceof Element && event.target.closest("[data-ai-chat-project-trigger]")) {
            return;
        }

        onClose();
    }, !dialogOpen);

    const openCreateDialog = () => {
        setDialogOpen(true);
    };

    return (
        <>
            <div aria-label="项目" className={styles.projectMenu} ref={menuRef} role="dialog">
                <Button className={styles.projectCreateRow} onClick={openCreateDialog} type="button" variant="text">
                    <Plus size={17} strokeWidth={1.8} />
                    创建新项目
                </Button>

                <div className={styles.projectList}>
                    <span className={styles.projectListLabel}>最近项目</span>
                    {projectsQuery.isPending ? (
                        <span className={styles.projectListHint}>正在加载项目…</span>
                    ) : projectsQuery.isError ? (
                        <div className={styles.projectListError}>
                            <span>{consoleErrorMessage(projectsQuery.error)}</span>
                            <button onClick={() => void projectsQuery.refetch()} type="button">
                                重试
                            </button>
                        </div>
                    ) : projects.length === 0 ? (
                        <span className={styles.projectListHint}>暂无项目</span>
                    ) : (
                        projects.map((project) => (
                            <button
                                aria-pressed={activeProjectId === project.id}
                                className={`${styles.projectListItem} ${
                                    activeProjectId === project.id ? styles.projectListItemActive : ""
                                }`}
                                key={project.id}
                                onClick={() => {
                                    onSelectProject?.(project);
                                    onClose();
                                }}
                                type="button"
                            >
                                <span className={styles.projectListItemName}>
                                    {project.name?.trim() || "未命名项目"}
                                </span>
                                <span className={styles.projectListItemMeta}>
                                    {project.assetIds?.length ?? 0} 个资料
                                </span>
                            </button>
                        ))
                    )}
                </div>
            </div>

            <ConversationProjectDialog
                key={dialogOpen ? "open" : "closed"}
                onClose={() => setDialogOpen(false)}
                onCreated={(project) => {
                    onProjectCreated?.(project);
                    onClose();
                }}
                open={dialogOpen}
            />
        </>
    );
}
