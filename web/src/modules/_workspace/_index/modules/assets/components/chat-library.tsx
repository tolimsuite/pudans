"use client";

import { useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { ChatBubbleIcon, ChatIcon, SearchErrorIcon } from "tdesign-icons-react";

import { confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatCount } from "@/modules/_workspace/_console/composables/_format";
import {
    CONVERSATION_SESSIONS_QUERY_KEY,
    CONVERSATION_SUMMARY_QUERY_KEY,
    type ConversationSession,
} from "@/modules/_workspace/_index/composables/_conversation";

import {
    ASSET_CHAT_SESSIONS_QUERY_KEY,
    CHAT_SESSION_LIMIT,
    deleteWorkspaceConversationSession,
} from "../composables/_library-data";
import { useWorkspaceChatSessionsQuery } from "../composables/_library-queries";
import styles from "../styles/assets-view.module.css";
import { ChatCard } from "./chat-card";
import { LibraryEmptyState } from "./library-empty-state";
import { LibraryHeader } from "./library-header";
import { LibraryInlineError, LibraryLoadingState } from "./library-state";
import { LibraryToolbar } from "./library-toolbar";

export function ChatLibrary() {
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const [keyword, setKeyword] = useState("");
    const sessionsQuery = useWorkspaceChatSessionsQuery();
    const sessions = sessionsQuery.data ?? [];
    const needle = keyword.trim().toLowerCase();
    const matchedSessions = needle ? sessions.filter((session) => sessionMatches(session, needle)) : sessions;
    const errorMessage = sessionsQuery.isError
        ? consoleErrorMessage(sessionsQuery.error, "聊天记录加载失败，请稍后重试。")
        : null;
    const resetFilters = () => setKeyword("");
    const deleteSession = async (session: ConversationSession) => {
        try {
            await deleteWorkspaceConversationSession(session.id);
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ASSET_CHAT_SESSIONS_QUERY_KEY }),
                queryClient.invalidateQueries({ queryKey: CONVERSATION_SESSIONS_QUERY_KEY }),
                queryClient.invalidateQueries({ queryKey: CONVERSATION_SUMMARY_QUERY_KEY }),
            ]);
            prompt.success({ content: "对话已删除。" });
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "删除对话失败，请稍后重试。") });
        }
    };
    const confirmDeleteSession = (session: ConversationSession) => {
        confirmGlobalDialog({
            confirmText: "删除",
            content: `删除「${session.title?.trim() || "未命名会话"}」后将无法恢复。`,
            danger: true,
            onConfirm: () => void deleteSession(session),
            title: "删除对话",
        });
    };

    return (
        <section aria-labelledby="chat-library-title" className={styles.library}>
            <LibraryHeader
                description="查看最近的 DANS 与创作会话，继续之前的对话。"
                icon={<ChatIcon size={20} />}
                id="chat-library-title"
                meta={sessionsQuery.data ? `${formatCount(sessions.length)} 个会话` : undefined}
                title="聊天记录"
                tone="violet"
            />

            <LibraryToolbar keyword={keyword} onKeywordChange={setKeyword} searchPlaceholder="搜索会话标题或简介" />

            {errorMessage && sessions.length === 0 ? (
                <LibraryEmptyState
                    actionLabel="重试"
                    alert
                    description={errorMessage}
                    icon={<SearchErrorIcon size={28} />}
                    onAction={() => void sessionsQuery.refetch()}
                    title="聊天记录加载失败"
                />
            ) : sessionsQuery.isPending ? (
                <LibraryLoadingState label="正在加载聊天记录" />
            ) : sessions.length === 0 ? (
                <LibraryEmptyState
                    dashed
                    description="当你在 DANS 或创作流程中开始对话后，会话会显示在这里。"
                    icon={<ChatBubbleIcon size={30} />}
                    iconTone="violet"
                    title="还没有聊天记录"
                />
            ) : matchedSessions.length === 0 ? (
                <LibraryEmptyState
                    actionLabel="清空搜索"
                    description="关键词只匹配已加载会话的标题和简介，清空搜索后再看看。"
                    icon={<SearchErrorIcon size={28} />}
                    onAction={resetFilters}
                    title="没有找到匹配的聊天"
                />
            ) : (
                <>
                    {errorMessage ? (
                        <LibraryInlineError
                            message={errorMessage}
                            onRetry={() => void sessionsQuery.refetch()}
                            retrying={sessionsQuery.isFetching}
                        />
                    ) : null}
                    <div className={styles.chatList}>
                        {matchedSessions.map((session) => (
                            <ChatCard key={session.id} onDelete={confirmDeleteSession} session={session} />
                        ))}
                    </div>
                    <div className={styles.endState}>
                        {sessions.length >= CHAT_SESSION_LIMIT
                            ? `仅加载最近 ${CHAT_SESSION_LIMIT} 个会话，搜索也只覆盖这些会话。`
                            : `共加载 ${formatCount(sessions.length)} 个会话，搜索只覆盖已加载的会话。`}
                    </div>
                </>
            )}
        </section>
    );
}

function sessionMatches(session: ConversationSession, keyword: string): boolean {
    const title = session.title?.toLowerCase() ?? "";
    const profile = session.profile?.toLowerCase() ?? "";

    return title.includes(keyword) || profile.includes(keyword);
}
