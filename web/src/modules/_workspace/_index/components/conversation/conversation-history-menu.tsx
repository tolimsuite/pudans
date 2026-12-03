"use client";

import { useMemo, useState } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDownIcon, MinusIcon } from "tdesign-icons-react";
import { Button, Popup, Skeleton } from "tdesign-react";

import { confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";

import {
    CONVERSATION_SESSIONS_QUERY_KEY,
    type ConversationSession,
    deleteConversationSessionWithCache,
    listMyConversationSessions,
} from "../../composables/_conversation";
import { sortConversationSessions } from "./conversation-history";
import styles from "./conversation.module.css";

type ConversationHistoryMenuProps = {
    activeSessionId: string | null;
    onSelect: (sessionId: string | null) => void;
    title: string;
};

export function ConversationHistoryMenu({ activeSessionId, onSelect, title }: ConversationHistoryMenuProps) {
    const queryClient = useQueryClient();
    const prompt = useMessagePrompt();
    const [open, setOpen] = useState(false);
    const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
    const sessionsQuery = useQuery({
        queryFn: () => listMyConversationSessions(100),
        queryKey: CONVERSATION_SESSIONS_QUERY_KEY,
    });
    const sessions = useMemo(() => sortConversationSessions(sessionsQuery.data ?? []), [sessionsQuery.data]);

    const deleteSession = async (session: ConversationSession) => {
        if (pendingDeleteId) {
            return;
        }

        setPendingDeleteId(session.id);
        try {
            await deleteConversationSessionWithCache(queryClient, session.id);
            if (session.id === activeSessionId) {
                onSelect(null);
            }
            prompt.success({ content: "会话已删除。" });
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "删除会话失败，请稍后重试。") });
        } finally {
            setPendingDeleteId(null);
        }
    };

    const confirmDelete = (session: ConversationSession) => {
        const sessionTitle = session.title?.trim() || "未命名会话";

        setOpen(false);
        confirmGlobalDialog({
            confirmText: "删除",
            content: `确定要删除会话「${sessionTitle}」吗？删除后不可恢复。`,
            danger: true,
            onConfirm: () => void deleteSession(session),
            title: "删除会话",
        });
    };

    const panel = (
        <div aria-label="历史对话" className={styles.historyPanel} role="menu">
            {sessionsQuery.isPending ? (
                <div className={styles.historyState} aria-label="正在加载历史对话">
                    {[0, 1, 2, 3].map((index) => (
                        <Skeleton animation="gradient" key={index} theme="text" />
                    ))}
                </div>
            ) : sessionsQuery.isError ? (
                <div className={styles.historyState} role="alert">
                    <span>{consoleErrorMessage(sessionsQuery.error, "历史对话加载失败。")}</span>
                    <Button onClick={() => void sessionsQuery.refetch()} size="small" variant="text">
                        重试
                    </Button>
                </div>
            ) : sessions.length === 0 ? (
                <div className={styles.historyEmpty}>暂无历史对话</div>
            ) : (
                sessions.map((session) => {
                    const sessionTitle = session.title?.trim() || "未命名会话";
                    const active = session.id === activeSessionId;

                    return (
                        <div
                            className={`${styles.historyItem} ${active ? styles.historyItemActive : ""}`}
                            key={session.id}
                            role="none"
                        >
                            <button
                                aria-checked={active}
                                className={styles.historyItemMain}
                                onClick={() => {
                                    onSelect(session.id);
                                    setOpen(false);
                                }}
                                role="menuitemradio"
                                title={sessionTitle}
                                type="button"
                            >
                                {sessionTitle}
                            </button>
                            <button
                                aria-label={`删除会话 ${sessionTitle}`}
                                className={styles.historyItemRemove}
                                disabled={pendingDeleteId === session.id}
                                onClick={() => confirmDelete(session)}
                                title="删除会话"
                                type="button"
                            >
                                <MinusIcon size={14} />
                            </button>
                        </div>
                    );
                })
            )}
        </div>
    );

    return (
        <Popup
            content={panel}
            onVisibleChange={(visible) => {
                setOpen(visible);
                if (visible && sessionsQuery.isStale) {
                    void sessionsQuery.refetch();
                }
            }}
            overlayClassName={styles.historyPopup}
            placement="bottom-left"
            showArrow={false}
            trigger="click"
            visible={open}
        >
            <button
                aria-expanded={open}
                aria-haspopup="menu"
                className={styles.titleButton}
                title={title}
                type="button"
            >
                <span className={styles.title} id="conversation-title">
                    {title}
                </span>
                <ChevronDownIcon className={styles.titleChevron} size={16} />
            </button>
        </Popup>
    );
}
