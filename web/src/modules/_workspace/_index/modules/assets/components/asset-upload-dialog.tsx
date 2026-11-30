"use client";

import { useState } from "react";

import { FileIcon, SoundIcon } from "tdesign-icons-react";
import { Input, RadioGroup } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";

import type { WorkspaceAssetUploadInput } from "../composables/_library-data";
import styles from "../styles/assets-view.module.css";

type AssetUploadDialogProps = {
    onClose: () => void;
    onSubmit: (input: WorkspaceAssetUploadInput) => Promise<boolean>;
};

const TYPE_OPTIONS = [
    { icon: FileIcon, label: "文档", value: "document" },
    { icon: SoundIcon, label: "音频", value: "audio" },
] as const;

export function AssetUploadDialog({ onClose, onSubmit }: AssetUploadDialogProps) {
    const [kind, setKind] = useState<WorkspaceAssetUploadInput["kind"]>("document");
    const [name, setName] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);

    const handleConfirm = async () => {
        const nextName = name.trim();

        if (!nextName) {
            setError("请填写文件名。");
            return;
        }

        setPending(true);
        setError(null);
        const saved = await onSubmit({ kind, name: nextName });
        setPending(false);

        if (saved) {
            onClose();
        }
    };

    return (
        <GlobalDialog
            confirmLoading={pending}
            confirmText="确定上传"
            onClose={onClose}
            onConfirm={() => void handleConfirm()}
            open
            title="上传文件"
            width={560}
        >
            <div className={styles.formStack}>
                <p className={styles.formHint}>演示模式使用 Mock 上传，保存后文件会立即出现在资产列表首位。</p>
                <div className={styles.formField}>
                    <span>文件类型</span>
                    <RadioGroup
                        className={styles.uploadTypeGrid}
                        onChange={(value) => setKind(String(value) as WorkspaceAssetUploadInput["kind"])}
                        options={TYPE_OPTIONS.map((option) => {
                            const Icon = option.icon;

                            return {
                                label: (
                                    <span className={styles.uploadTypeLabel}>
                                        <Icon size={18} />
                                        {option.label}
                                    </span>
                                ),
                                value: option.value,
                            };
                        })}
                        theme="button"
                        value={kind}
                        variant="default-filled"
                    />
                </div>
                <label className={styles.formField}>
                    <span>文件名</span>
                    <Input
                        maxlength={80}
                        onChange={(value) => setName(String(value))}
                        placeholder={kind === "audio" ? "例如：品牌播客片头.wav" : "例如：品牌策划案.pdf"}
                        value={name}
                    />
                </label>
                {error ? <p className={styles.formError}>{error}</p> : null}
            </div>
        </GlobalDialog>
    );
}
