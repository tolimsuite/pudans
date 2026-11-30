"use client";

import { Tabs } from "tdesign-react";

import type { ConversationTabItem } from "./conversation-types";
import styles from "./conversation.module.css";

type ConversationSessionTabsProps = {
    activeSessionId: string | null;
    onCreate: () => void;
    onClose: (sessionId: string) => void;
    onSelect: (sessionId: string) => void;
    sessions: ConversationTabItem[];
};

export function ConversationSessionTabs({
    activeSessionId,
    onCreate,
    onClose,
    onSelect,
    sessions,
}: ConversationSessionTabsProps) {
    if (sessions.length === 0) {
        return null;
    }

    return (
        <Tabs
            addable
            className={styles.tabs}
            list={sessions.map((session) => ({
                label: (
                    <span className={styles.tabLabel} title={session.title}>
                        {session.title}
                    </span>
                ),
                removable: true,
                value: session.id,
            }))}
            onAdd={() => onCreate()}
            onChange={(value: string | number | undefined) => {
                if (value !== undefined && value !== null) {
                    onSelect(String(value));
                }
            }}
            onRemove={({ value }) => onClose(String(value))}
            value={activeSessionId ?? undefined}
        />
    );
}
