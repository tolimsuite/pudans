import type { ReactNode } from "react";

import { Button } from "tdesign-react";

import { LIBRARY_TONE_CLASS, type LibraryTone } from "../composables/_library-tone";
import styles from "../styles/assets-view.module.css";

type LibraryEmptyStateProps = {
    actionLabel?: string;
    alert?: boolean;
    dashed?: boolean;
    description: string;
    icon: ReactNode;
    iconTone?: LibraryTone;
    onAction?: () => void;
    title: string;
};

export function LibraryEmptyState({
    actionLabel,
    alert = false,
    dashed = false,
    description,
    icon,
    iconTone = "brand",
    onAction,
    title,
}: LibraryEmptyStateProps) {
    return (
        <div
            className={`${styles.emptyCard} ${dashed ? styles.emptyCardDashed : ""}`}
            role={alert ? "alert" : undefined}
        >
            <span className={`${styles.emptyIcon} ${LIBRARY_TONE_CLASS[iconTone]}`}>{icon}</span>
            <h3 className={styles.emptyTitle}>{title}</h3>
            <p className={styles.emptyDescription}>{description}</p>
            {actionLabel && onAction ? (
                <Button onClick={onAction} variant="outline">
                    {actionLabel}
                </Button>
            ) : null}
        </div>
    );
}
