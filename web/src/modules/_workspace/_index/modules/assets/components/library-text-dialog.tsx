"use client";

import { useState } from "react";

import { Input, Textarea } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";

import styles from "../styles/assets-view.module.css";

type LibraryTextDialogProps = {
    confirmText?: string;
    description?: string;
    initialValue: string;
    label: string;
    maxLength?: number;
    multiline?: boolean;
    onClose: () => void;
    onSubmit: (value: string) => Promise<boolean>;
    placeholder?: string;
    title: string;
};

export function LibraryTextDialog({
    confirmText = "保存",
    description,
    initialValue,
    label,
    maxLength = 80,
    multiline = false,
    onClose,
    onSubmit,
    placeholder,
    title,
}: LibraryTextDialogProps) {
    const [value, setValue] = useState(initialValue);
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);

    const handleConfirm = async () => {
        const nextValue = value.trim();

        if (!nextValue) {
            setError(`${label}不能为空。`);
            return;
        }

        setPending(true);
        setError(null);
        const saved = await onSubmit(nextValue);
        setPending(false);

        if (saved) {
            onClose();
        }
    };

    return (
        <GlobalDialog
            confirmLoading={pending}
            confirmText={confirmText}
            onClose={onClose}
            onConfirm={() => void handleConfirm()}
            open
            title={title}
            width={560}
        >
            <div className={styles.formStack}>
                {description ? <p className={styles.formHint}>{description}</p> : null}
                <label className={styles.formField}>
                    <span>{label}</span>
                    {multiline ? (
                        <Textarea
                            autosize={{ maxRows: 8, minRows: 4 }}
                            maxlength={maxLength}
                            onChange={(next) => setValue(String(next))}
                            placeholder={placeholder}
                            value={value}
                        />
                    ) : (
                        <Input
                            maxlength={maxLength}
                            onChange={(next) => setValue(String(next))}
                            placeholder={placeholder}
                            value={value}
                        />
                    )}
                </label>
                {error ? <p className={styles.formError}>{error}</p> : null}
            </div>
        </GlobalDialog>
    );
}
