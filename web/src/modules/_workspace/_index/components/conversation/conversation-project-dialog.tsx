"use client";

import { useEffect, useRef, useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Cloud, Folder, FolderOpen } from "lucide-react";
import { Input, MessagePlugin, Textarea } from "tdesign-react";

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
import { type WorkspaceAsset, uploadWorkspaceAssets } from "../../composables/_workspace-assets";
import styles from "../../styles/ai-chat-composer.module.css";
import { ConversationProjectAssetsDialog } from "./conversation-project-assets-dialog";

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
    const [description, setDescription] = useState("");
    const [instructionsOpen, setInstructionsOpen] = useState(false);
    const [files, setFiles] = useState<File[]>([]);
    const [folderName, setFolderName] = useState<string>();
    const [libraryAssets, setLibraryAssets] = useState<WorkspaceAsset[]>([]);
    const [assetsPickerOpen, setAssetsPickerOpen] = useState(false);
    const [createdProject, setCreatedProject] = useState<ConversationProject | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const folderInputRef = useRef<HTMLInputElement>(null);
    const folderPickPendingRef = useRef(false);

    const resetForm = () => {
        folderPickPendingRef.current = false;
        setProjectName("");
        setDescription("");
        setInstructionsOpen(false);
        setFiles([]);
        setFolderName(undefined);
        setLibraryAssets([]);
        setAssetsPickerOpen(false);
        setCreatedProject(null);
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
                const uploadedAssetIds =
                    files.length > 0
                        ? await uploadWorkspaceAssets(files, {
                              module: "agent",
                              source: "upload",
                          })
                        : [];

                project = await createConversationProject({
                    assetIds: [...uploadedAssetIds, ...libraryAssets.map((asset) => asset.id)],
                    description,
                    name,
                });
                setCreatedProject(project);
                setFiles([]);
                setFolderName(undefined);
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

    const fieldsLocked = submitting || Boolean(createdProject);

    return (
        <>
            <GlobalDialog
                confirmLoading={submitting}
                confirmText={createdProject ? "创建会话" : "创建"}
                onClose={closeDialog}
                onConfirm={() => void createProject()}
                open={open}
                title="创建项目"
                width={520}
            >
                <div className={styles.projectDialogBody}>
                    <span className={styles.projectDialogLabel}>项目名称</span>
                    <Input
                        autofocus
                        disabled={fieldsLocked}
                        onChange={(value) => setProjectName(String(value))}
                        placeholder="输入项目名称..."
                        prefixIcon={<Folder size={16} strokeWidth={1.8} />}
                        value={projectName}
                    />

                    <span className={styles.projectDialogLabel}>工作目录</span>
                    <button
                        className={`${styles.projectPickerField} ${folderName ? styles.projectPickerFieldActive : ""}`}
                        disabled={fieldsLocked}
                        onClick={() => void chooseFolder()}
                        type="button"
                    >
                        <FolderOpen size={16} strokeWidth={1.8} />
                        <span className={styles.projectPickerText}>
                            {folderName ? `${folderName}（${files.length} 个文件）` : "添加本地文件夹"}
                        </span>
                    </button>

                    <span className={styles.projectDialogLabel}>项目资料</span>
                    <button
                        className={`${styles.projectPickerField} ${
                            libraryAssets.length > 0 ? styles.projectPickerFieldActive : ""
                        }`}
                        disabled={fieldsLocked}
                        onClick={() => setAssetsPickerOpen(true)}
                        type="button"
                    >
                        <Cloud size={16} strokeWidth={1.8} />
                        <span className={styles.projectPickerText}>
                            {libraryAssets.length > 0
                                ? `已选择 ${libraryAssets.length} 个资料库文件`
                                : "选择资料库文件"}
                        </span>
                    </button>

                    <button
                        className={styles.projectInstructionToggle}
                        disabled={fieldsLocked}
                        onClick={() => setInstructionsOpen((current) => !current)}
                        type="button"
                    >
                        添加项目指令或偏好描述
                        <ChevronDown
                            className={`${styles.projectInstructionChevron} ${
                                instructionsOpen ? styles.projectInstructionChevronOpen : ""
                            }`}
                            size={16}
                            strokeWidth={1.8}
                        />
                    </button>
                    {instructionsOpen ? (
                        <Textarea
                            autosize={{ maxRows: 6, minRows: 3 }}
                            disabled={fieldsLocked}
                            onChange={(value) => setDescription(String(value))}
                            placeholder="提供当前项目的背景信息，让回复更精准、更符合要求..."
                            value={description}
                        />
                    ) : null}

                    {createdProject ? (
                        <p className={styles.projectDialogNote}>
                            项目「{createdProject.name?.trim() || projectName}」已创建，重试只会继续创建会话。
                        </p>
                    ) : null}
                </div>
            </GlobalDialog>

            {assetsPickerOpen ? (
                <ConversationProjectAssetsDialog
                    onClose={() => setAssetsPickerOpen(false)}
                    onConfirm={(assets) => {
                        setLibraryAssets(assets);
                        setAssetsPickerOpen(false);
                    }}
                    open
                    selected={libraryAssets}
                />
            ) : null}

            <input
                hidden
                multiple
                onChange={(event) => {
                    const selectedCount = event.target.files?.length ?? 0;

                    replaceFiles(event.target.files);
                    event.target.value = "";
                    if (selectedCount === 0) {
                        void MessagePlugin.info("未选择文件；空文件夹可直接填写项目名称创建空项目。");
                    }
                }}
                ref={folderInputRef}
                type="file"
            />
        </>
    );
}
