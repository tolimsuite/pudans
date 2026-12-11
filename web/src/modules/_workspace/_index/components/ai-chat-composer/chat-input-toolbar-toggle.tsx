"use client";

import { Button } from "tdesign-react";

import styles from "../../styles/ai-chat-composer.module.css";

type ChatInputToolbarToggleProps = {
    active: boolean;
    ariaLabel?: string;
    disabled?: boolean;
    icon: React.ReactNode;
    label: string;
    onClick: () => void;
    title: string;
};

export function ChatInputToolbarToggle({
    active,
    ariaLabel,
    disabled = false,
    icon,
    label,
    onClick,
    title,
}: ChatInputToolbarToggleProps) {
    return (
        <Button
            aria-label={ariaLabel ?? title}
            aria-pressed={active}
            className={`${styles.toolbarToggle} ${active ? styles.toolbarToggleActive : ""}`}
            disabled={disabled}
            onClick={onClick}
            title={title}
            type="button"
            variant="text"
        >
            {icon}
            {label}
        </Button>
    );
}
