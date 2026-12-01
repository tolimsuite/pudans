"use client";

import { type ChangeEvent, useRef, useState } from "react";

import { AddIcon, CloseCircleFilledIcon } from "tdesign-icons-react";

import { GlobalDialog } from "@/components/ui";
import { formatBytes } from "@/modules/_workspace/_console/composables/_format";

import styles from "../styles/assets-view.module.css";

type AssetUploadDialogProps = {
    onClose: () => void;
    onSubmit: (files: File[]) => Promise<boolean>;
};

export function AssetUploadDialog({ onClose, onSubmit }: AssetUploadDialogProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [files, setFiles] = useState<File[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);

    const appendFiles = (event: ChangeEvent<HTMLInputElement>) => {
        const selected = Array.from(event.currentTarget.files ?? []);

        if (selected.length === 0) {
            return;
        }

        setFiles((current) => {
            const existing = new Set(current.map(fileKey));

            return [...current, ...selected.filter((file) => !existing.has(fileKey(file)))];
        });
        setError(null);
        event.currentTarget.value = "";
    };

    const removeFile = (target: File) => {
        setFiles((current) => current.filter((file) => fileKey(file) !== fileKey(target)));
    };

    const handleConfirm = async () => {
        if (files.length === 0) {
            setError("请先选择要上传的文件。");
            return;
        }

        setPending(true);
        setError(null);
        const saved = await onSubmit(files);
        setPending(false);

        if (saved) {
            onClose();
        }
    };

    return (
        <GlobalDialog
            confirmLoading={pending}
            confirmText="开始上传"
            onClose={onClose}
            onConfirm={() => void handleConfirm()}
            open
            title="上传文件"
            width={560}
        >
            <div className={styles.formStack}>
                <p className={styles.formHint}>文件会上传到当前工作区，完成后立即出现在文件资产列表。</p>
                <input hidden multiple onChange={appendFiles} ref={inputRef} type="file" />
                <button className={styles.uploadDropzone} onClick={() => inputRef.current?.click()} type="button">
                    <span aria-hidden className={styles.uploadDropzoneIcon}>
                        <AddIcon size={22} />
                    </span>
                    <span className={styles.uploadDropzoneCopy}>
                        <strong>选择文件</strong>
                        <span>支持音频、文档、图片、视频与其他文件，可多选</span>
                    </span>
                </button>
                {files.length > 0 ? (
                    <ul aria-label="待上传文件" className={styles.uploadFileList}>
                        {files.map((file) => (
                            <li className={styles.uploadFileRow} key={fileKey(file)}>
                                <span className={styles.uploadFileCopy}>
                                    <span className={styles.uploadFileName} title={file.name}>
                                        {file.name}
                                    </span>
                                    <span className={styles.uploadFileMeta}>{formatBytes(file.size)}</span>
                                </span>
                                <button
                                    aria-label={`移除 ${file.name}`}
                                    className={styles.uploadFileRemove}
                                    disabled={pending}
                                    onClick={() => removeFile(file)}
                                    type="button"
                                >
                                    <CloseCircleFilledIcon size={16} />
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : null}
                {error ? <p className={styles.formError}>{error}</p> : null}
            </div>
        </GlobalDialog>
    );
}

function fileKey(file: File): string {
    return `${file.name}:${file.size}:${file.lastModified}`;
}
