"use client";

import { ChatBubbleSmileIcon } from "tdesign-icons-react";

import { ConversationErrorNotice } from "./conversation-error-notice";
import styles from "./conversation.module.css";

type ConversationEmptyProps = {
    errorMessage?: string;
    hasSession: boolean;
};

export function ConversationEmpty({ errorMessage, hasSession }: ConversationEmptyProps) {
    return (
        <div className={styles.empty}>
            <div className={styles.emptyIcon}>
                <ChatBubbleSmileIcon size={28} />
            </div>
            <h2 className={styles.emptyTitle}>{hasSession ? "这段会话还没有消息" : "开始一段新对话"}</h2>
            <p className={styles.emptyDescription}>
                {hasSession
                    ? "当前没有消息或生成记录。若上次发送未完成，请重新发送；也可以在左侧删除该会话。"
                    : "输入消息后会自动创建会话；也可以在左侧选择已有会话继续。"}
            </p>
            {errorMessage ? (
                <ConversationErrorNotice className={styles.emptyErrorNotice}>
                    <strong>上次提交失败。</strong>
                    {errorMessage}
                </ConversationErrorNotice>
            ) : null}
        </div>
    );
}
