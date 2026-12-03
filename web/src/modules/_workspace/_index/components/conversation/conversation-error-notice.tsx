"use client";

import type { ReactNode } from "react";

import { CircleAlert } from "lucide-react";

import styles from "./conversation.module.css";

type ConversationErrorNoticeProps = {
    children: ReactNode;
    className?: string;
};

export function ConversationErrorNotice({ children, className }: ConversationErrorNoticeProps) {
    return (
        <div className={[styles.errorNotice, className].filter(Boolean).join(" ")} role="alert">
            <CircleAlert aria-hidden size={15} />
            <span>{children}</span>
        </div>
    );
}
