"use client";

import { useState } from "react";

import { Button, Input } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";

type WorkRenameDialogProps = {
    initialTitle: string;
    onClose: () => void;
    onSubmit: (title: string) => void;
    pending?: boolean;
    dialogTitle?: string;
};

export function WorkRenameDialog({
    initialTitle,
    onClose,
    onSubmit,
    pending = false,
    dialogTitle = "重命名作品",
}: WorkRenameDialogProps) {
    const [title, setTitle] = useState(initialTitle);
    const trimmed = title.trim();

    return (
        <GlobalDialog
            footer={
                <div className="flex items-center justify-end gap-2">
                    <Button disabled={pending} onClick={onClose} variant="outline">
                        取消
                    </Button>
                    <Button
                        disabled={!trimmed || pending}
                        loading={pending}
                        onClick={() => onSubmit(trimmed)}
                        theme="primary"
                    >
                        保存
                    </Button>
                </div>
            }
            onClose={onClose}
            open
            title={dialogTitle}
            width={480}
        >
            <Input
                clearable
                maxlength={64}
                onChange={(value) => setTitle(value)}
                placeholder="请输入作品标题"
                value={title}
            />
        </GlobalDialog>
    );
}
