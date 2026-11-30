"use client";

import { useEffect, useRef, useState } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderOpen, Plus, Upload } from "lucide-react";
import { Button, Input, MessagePlugin } from "tdesign-react";

import { GlobalDialog } from "@/components/ui/global-dialog";
import { useClickOutside } from "@/hooks/ui/use-click-outside";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";

import {
    CONVERSATION_PROJECTS_QUERY_KEY,
    CONVERSATION_SESSIONS_QUERY_KEY,
    CONVERSATION_SUMMARY_QUERY_KEY,
    type ConversationProject,
    createConversationProject,
    createProjectConversationSession,
    listMyConversationProjects,
} from "../../composables/_conversation";
import { uploadWorkspaceAssets } from "../../composables/_workspace-assets";
import styles from "../../styles/ai-chat-composer.module.css";

type ChatInputProjectPanelProps = {
    activeProjectId?: string;
    onClose: () => void;
    onProjectCreated?: (project: ConversationProject) => void;
    onSelectProject?: (project: ConversationProject) => void;
};

type BrowserFile = File & { webkitRelativePath?: string };

export function ChatInputProjectPanel({
    activeProjectId,
    onClose,
    onProjectCreated,
    onSelectProject,
}: ChatInputProjectPanelProps) {
    const queryClient = useQueryClient();
    const [dialogOpen, setDialogOpen] = useState(false);
    const [projectName, setProjectName] = useState("");
    const [files, setFiles] = useState<File[]>([]);
    const [createdProject, setCreatedProject] = useState<ConversationProject | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const folderInputRef = useRef<HTMLInputElement>(null);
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

    useEffect(() => {
        folderInputRef.current?.setAttribute("webkitdirectory", "");
        folderInputRef.current?.setAttribute("directory", "");
    }, []);

    const resetForm = () => {
        setProjectName("");
        setFiles([]);
        setCreatedProject(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
        if (folderInputRef.current) {
            folderInputRef.current.value = "";
        }
    };

    const openCreateDialog = () => {
        resetForm();
        setDialogOpen(true);
    };

    const closeCreateDialog = () => {
        if (submitting) {
            return;
        }

        setDialogOpen(false);
        resetForm();
    };

    const chooseFiles = () => {
        fileInputRef.current?.click();
    };

    const chooseFolder = () => {
        folderInputRef.current?.click();
    };

    const replaceFiles = (list: FileList | null) => {
        setFiles(Array.from(list ?? []));
    };

    const createProject = async () => {
        if (submitting) {
            return;
        }

        const name = projectName.trim();

        if (!createdProject && !name) {
            void MessagePlugin.warning("请输入项目名称");
            return;
        }

        setSubmitting(true);
        let project = createdProject;

        try {
            if (!project) {
                const assetIds =
                    files.length > 0
                        ? await uploadWorkspaceAssets(files, {
                              module: "agent",
                              source: "upload",
                          })
                        : [];

                project = await createConversationProject({ assetIds, name });
                setCreatedProject(project);
                onProjectCreated?.(project);
                setFiles([]);
                void queryClient.invalidateQueries({ queryKey: CONVERSATION_PROJECTS_QUERY_KEY });
            }

            try {
                await createProjectConversationSession(project.id, "新会话");
            } catch (error) {
                void MessagePlugin.error(
                    consoleErrorMessage(error, `项目「${project.name ?? name}」已创建，但会话创建失败，请重试。`),
                );
                return;
            }

            await Promise.all([
                queryClient.invalidateQueries({ queryKey: CONVERSATION_PROJECTS_QUERY_KEY }),
                queryClient.invalidateQueries({ queryKey: CONVERSATION_SESSIONS_QUERY_KEY }),
                queryClient.invalidateQueries({ queryKey: CONVERSATION_SUMMARY_QUERY_KEY }),
            ]);
            setDialogOpen(false);
            resetForm();
            onClose();
            void MessagePlugin.success(`项目「${project.name ?? name}」已创建`);
        } catch (error) {
            void MessagePlugin.error(consoleErrorMessage(error, "项目创建失败，请稍后重试。"));
        } finally {
            setSubmitting(false);
        }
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

            <GlobalDialog
                confirmLoading={submitting}
                confirmText={createdProject ? "创建会话" : "创建"}
                onClose={closeCreateDialog}
                onConfirm={() => void createProject()}
                open={dialogOpen}
                title="新建项目"
                width={460}
            >
                <div className={styles.projectDialogBody}>
                    <p>项目会归档本次选择的文件，并自动创建一条项目会话。</p>
                    <Input
                        autofocus
                        disabled={submitting || Boolean(createdProject)}
                        onChange={(value) => setProjectName(String(value))}
                        placeholder="例如：2026 品牌焕新"
                        value={projectName}
                    />
                    <div className={styles.projectFileActions}>
                        <Button
                            disabled={submitting || Boolean(createdProject)}
                            onClick={chooseFiles}
                            type="button"
                            variant="outline"
                        >
                            <Upload size={16} strokeWidth={1.8} />
                            选择文件
                        </Button>
                        <Button
                            disabled={submitting || Boolean(createdProject)}
                            onClick={chooseFolder}
                            type="button"
                            variant="outline"
                        >
                            <FolderOpen size={16} strokeWidth={1.8} />
                            选择文件夹
                        </Button>
                    </div>
                    <span className={styles.projectFileSummary}>
                        {files.length > 0 ? `已选择 ${files.length} 个文件` : "未选择文件，也可以创建空项目"}
                    </span>
                    {files.length > 0 ? (
                        <div className={styles.projectFileList}>
                            {files.map((file, index) => (
                                <span className={styles.projectFileName} key={`${file.name}-${index}`}>
                                    {(file as BrowserFile).webkitRelativePath || file.name}
                                </span>
                            ))}
                        </div>
                    ) : null}
                    {createdProject ? (
                        <p>项目「{createdProject.name?.trim() || projectName}」已创建，重试只会继续创建会话。</p>
                    ) : null}
                </div>
            </GlobalDialog>

            <input
                hidden
                multiple
                onChange={(event) => {
                    replaceFiles(event.target.files);
                    event.target.value = "";
                }}
                ref={fileInputRef}
                type="file"
            />
            <input
                hidden
                multiple
                onChange={(event) => {
                    replaceFiles(event.target.files);
                    event.target.value = "";
                }}
                ref={folderInputRef}
                type="file"
            />
        </>
    );
}
