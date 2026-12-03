"use client";

import { useEffect, useRef, useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { FolderOpen, Upload } from "lucide-react";
import { Button, Input, MessagePlugin } from "tdesign-react";

import { GlobalDialog } from "@/components/ui/global-dialog";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";

import {
    CONVERSATION_PROJECTS_QUERY_KEY,
    CONVERSATION_SESSIONS_QUERY_KEY,
    CONVERSATION_SUMMARY_QUERY_KEY,
    type ConversationProject,
    type ConversationSession,
    createConversationProject,
    createProjectConversationSession,
} from "../../composables/_conversation";
import { uploadWorkspaceAssets } from "../../composables/_workspace-assets";
import styles from "../../styles/ai-chat-composer.module.css";

type BrowserFile = File & { webkitRelativePath?: string };

type DirectoryPickerWindow = Window & {
    showDirectoryPicker?: (options?: { mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;
};

type ConversationProjectDialogProps = {
    onClose: () => void;
    onCreated?: (project: ConversationProject, session: ConversationSession) => void;
    open: boolean;
};

async function collectDirectoryFiles(
    directory: FileSystemDirectoryHandle,
    pathPrefix: string,
    files: File[],
): Promise<void> {
    for await (const [name, entry] of directory.entries()) {
        const relativePath = `${pathPrefix}/${name}`;

        if (entry.kind === "directory") {
            await collectDirectoryFiles(entry, relativePath, files);
            continue;
        }

        const file = await entry.getFile();

        Object.defineProperty(file, "webkitRelativePath", {
            configurable: true,
            value: relativePath,
        });
        files.push(file);
    }
}

export function ConversationProjectDialog({ onClose, onCreated, open }: ConversationProjectDialogProps) {
    const queryClient = useQueryClient();
    const [projectName, setProjectName] = useState("");
    const [files, setFiles] = useState<File[]>([]);
    const [folderName, setFolderName] = useState<string>();
    const [folderPickEmpty, setFolderPickEmpty] = useState(false);
    const [createdProject, setCreatedProject] = useState<ConversationProject | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const folderInputRef = useRef<HTMLInputElement>(null);
    const folderPickPendingRef = useRef(false);

    const resetForm = () => {
        folderPickPendingRef.current = false;
        setProjectName("");
        setFiles([]);
        setFolderName(undefined);
        setFolderPickEmpty(false);
        setCreatedProject(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
        if (folderInputRef.current) {
            folderInputRef.current.value = "";
        }
    };

    useEffect(() => {
        folderInputRef.current?.setAttribute("webkitdirectory", "");
        folderInputRef.current?.setAttribute("directory", "");
    }, []);

    useEffect(() => {
        // 目录选择器关闭后补一次提示，避免空文件夹不触发 change 事件。
        const handleWindowFocus = () => {
            if (!folderPickPendingRef.current) {
                return;
            }

            folderPickPendingRef.current = false;
            window.setTimeout(() => {
                if ((folderInputRef.current?.files?.length ?? 0) === 0) {
                    setFolderPickEmpty(true);
                    void MessagePlugin.info("未选择文件；空文件夹可直接填写项目名称创建空项目。");
                }
            }, 200);
        };

        window.addEventListener("focus", handleWindowFocus);
        return () => window.removeEventListener("focus", handleWindowFocus);
    }, []);

    const closeDialog = () => {
        if (submitting) {
            return;
        }

        resetForm();
        onClose();
    };

    const chooseFiles = () => {
        setFolderPickEmpty(false);
        fileInputRef.current?.click();
    };

    const chooseFolder = async () => {
        const showDirectoryPicker = (window as DirectoryPickerWindow).showDirectoryPicker;

        if (!showDirectoryPicker) {
            folderPickPendingRef.current = true;
            folderInputRef.current?.click();
            return;
        }

        try {
            const directory = await showDirectoryPicker.call(window, { mode: "read" });
            const selectedFiles: File[] = [];

            await collectDirectoryFiles(directory, directory.name, selectedFiles);

            setFiles(selectedFiles);
            setFolderName(directory.name);
            setFolderPickEmpty(selectedFiles.length === 0);
            if (selectedFiles.length === 0) {
                void MessagePlugin.info(`文件夹「${directory.name}」为空，可直接填写项目名称创建空项目。`);
            }
        } catch (error) {
            if ((error as { name?: string }).name === "AbortError") {
                return;
            }

            void MessagePlugin.error(consoleErrorMessage(error, "选择文件夹失败，请稍后重试。"));
        }
    };

    const replaceFiles = (list: FileList | null) => {
        folderPickPendingRef.current = false;
        const selectedFiles = Array.from(list ?? []);
        const selectedFolderName = selectedFiles
            .map((file) => (file as BrowserFile).webkitRelativePath?.split("/")[0])
            .find((value) => Boolean(value));

        setFolderName(selectedFolderName);
        setFiles(selectedFiles);
        if (selectedFiles.length > 0) {
            setFolderPickEmpty(false);
        }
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
                setFiles([]);
                setFolderName(undefined);
                setFolderPickEmpty(false);
                void queryClient.invalidateQueries({ queryKey: CONVERSATION_PROJECTS_QUERY_KEY });
            }

            let session: ConversationSession;

            try {
                session = await createProjectConversationSession(project.id, "新会话");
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
            onCreated?.(project, session);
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
            <GlobalDialog
                confirmLoading={submitting}
                confirmText={createdProject ? "创建会话" : "创建"}
                onClose={closeDialog}
                onConfirm={() => void createProject()}
                open={open}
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
                            onClick={() => void chooseFolder()}
                            type="button"
                            variant="outline"
                        >
                            <FolderOpen size={16} strokeWidth={1.8} />
                            选择文件夹
                        </Button>
                    </div>
                    <span className={styles.projectFileSummary}>
                        {files.length > 0
                            ? folderName
                                ? `已选择文件夹「${folderName}」中的 ${files.length} 个文件`
                                : `已选择 ${files.length} 个文件`
                            : folderPickEmpty
                              ? "所选文件夹为空，可直接创建空项目"
                              : folderName
                                ? `文件夹「${folderName}」为空，可直接创建空项目`
                                : "未选择文件，也可以创建空项目"}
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
                    const selectedCount = event.target.files?.length ?? 0;

                    replaceFiles(event.target.files);
                    event.target.value = "";
                    if (selectedCount === 0) {
                        setFolderPickEmpty(true);
                        void MessagePlugin.info("未选择文件；空文件夹可直接填写项目名称创建空项目。");
                    }
                }}
                ref={folderInputRef}
                type="file"
            />
        </>
    );
}
