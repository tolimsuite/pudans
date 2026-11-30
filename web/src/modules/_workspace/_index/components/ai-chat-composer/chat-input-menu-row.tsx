"use client";

import { type ReactNode } from "react";

import { Button } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";

export type ComposerMenuTone = "amber" | "blue" | "cyan" | "green" | "orange" | "purple" | "red" | "teal";

type ChatInputMenuRowProps = {
    ariaDisabled?: boolean;
    description?: string;
    icon: ReactNode;
    label: string;
    onSelect: () => void;
    selected?: boolean;
    tone?: ComposerMenuTone;
    trailing?: ReactNode;
};

export function ChatInputMenuRow({
    ariaDisabled,
    description,
    icon,
    label,
    onSelect,
    selected = false,
    tone,
    trailing,
}: ChatInputMenuRowProps) {
    return (
        <Button
            aria-disabled={ariaDisabled || undefined}
            aria-pressed={selected}
            className={`${styles.skillRow} ${selected ? styles.skillRowSelected : ""}`}
            onClick={onSelect}
            type="button"
            variant="text"
        >
            <span className={styles.skillIcon} data-tone={tone}>
                {icon}
            </span>
            <span className={styles.skillTitle}>{label}</span>
            {description ? <span className={styles.skillDescription}>{description}</span> : null}
            {trailing}
        </Button>
    );
}
