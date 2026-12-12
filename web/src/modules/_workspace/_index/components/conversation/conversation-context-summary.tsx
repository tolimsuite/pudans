"use client";

import { Archive } from "lucide-react";
import { Collapse } from "tdesign-react";

import type { ConversationContextSummary as ConversationContextSummaryData } from "./conversation-types";
import { formatConversationTokens } from "./conversation-utils";
import styles from "./conversation.module.css";

type ConversationContextSummaryProps = {
    summary: ConversationContextSummaryData;
};

export function ConversationContextSummary({ summary }: ConversationContextSummaryProps) {
    return (
        <div className={styles.contextSummaryCard}>
            <Collapse borderless className={styles.contextSummaryCollapse}>
                <Collapse.Panel
                    header={
                        <div className={styles.contextSummaryHeader}>
                            <span className={styles.contextSummaryTitle}>
                                <Archive aria-hidden size={15} strokeWidth={1.8} />
                                上下文已压缩
                            </span>
                            <span className={styles.contextSummaryMeta}>
                                {summary.messageIds.length} 条消息 · {formatConversationTokens(summary.tokensBefore)} →{" "}
                                {formatConversationTokens(summary.tokensAfter)}
                            </span>
                        </div>
                    }
                    value="summary"
                >
                    <p className={styles.contextSummaryText}>{summary.text || "暂无摘要内容。"}</p>
                </Collapse.Panel>
            </Collapse>
        </div>
    );
}
