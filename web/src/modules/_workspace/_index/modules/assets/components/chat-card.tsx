import { ArrowRightIcon, ChatBubbleIcon, DeleteIcon, TimeIcon } from "tdesign-icons-react";
import { Button, Tag } from "tdesign-react";

import { formatDateTime } from "@/modules/_workspace/_console/composables/_format";
import { conversationSidebarTime } from "@/modules/_workspace/_index/components/conversation/conversation-utils";
import type { ConversationSession } from "@/modules/_workspace/_index/composables/_conversation";
import { INDEX_PAGE_KEYS, indexPageHref } from "@/routes/(_workspace)/(_index)/paths";

import { sessionStatusLabel } from "../composables/_library-data";
import styles from "../styles/assets-view.module.css";

type ChatCardProps = {
    onDelete: (session: ConversationSession) => void;
    session: ConversationSession;
};

export function ChatCard({ onDelete, session }: ChatCardProps) {
    const title = session.title?.trim() || "未命名会话";
    const latestMessage = conversationSidebarTime(session.lastMessageAt);
    const href = indexPageHref(INDEX_PAGE_KEYS.conversation, [session.id]);

    return (
        <article className={styles.chatCard}>
            <div className={styles.chatHeading}>
                <span aria-hidden className={styles.chatIcon}>
                    <ChatBubbleIcon size={19} />
                </span>
                <div className={styles.chatHeadingCopy}>
                    <h3 className={styles.chatTitle} title={title}>
                        {title}
                    </h3>
                    {session.profile?.trim() ? <p className={styles.chatProfile}>{session.profile.trim()}</p> : null}
                </div>
                {session.status ? (
                    <Tag size="small" theme={session.status === "active" ? "success" : "default"} variant="light">
                        {sessionStatusLabel(session.status)}
                    </Tag>
                ) : null}
            </div>
            <div className={styles.chatMeta}>
                <span>
                    <ChatBubbleIcon size={14} />
                    {latestMessage ? `最近消息 ${latestMessage}` : "暂无消息记录"}
                </span>
                <span>
                    <TimeIcon size={14} />
                    更新于 {formatDateTime(session.updatedAt ?? session.createdAt)}
                </span>
            </div>
            <div className={styles.chatActions}>
                <Button href={href} icon={<ArrowRightIcon />} size="small" theme="primary" variant="outline">
                    继续对话
                </Button>
                <Button
                    icon={<DeleteIcon />}
                    onClick={() => onDelete(session)}
                    size="small"
                    theme="danger"
                    variant="outline"
                >
                    删除对话
                </Button>
            </div>
        </article>
    );
}
