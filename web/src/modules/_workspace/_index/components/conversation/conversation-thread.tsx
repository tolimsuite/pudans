"use client";

import { useLayoutEffect, useRef } from "react";

import dynamic from "next/dynamic";

import type { GenerationTaskSummary } from "@pudans-dev/api-client";
import type { ActivityContent } from "@tdesign-react/chat";
import { Button, Empty } from "tdesign-react";

import { ConversationEmpty } from "./conversation-empty";
import { ConversationErrorNotice } from "./conversation-error-notice";
import { ConversationGenerationTurn } from "./conversation-generation-turn";
import { ConversationMessage, type ConversationViewer } from "./conversation-message";
import type { ConversationTimelineMessage } from "./conversation-types";
import { messageText } from "./conversation-utils";
import styles from "./conversation.module.css";

const ChatLoading = dynamic(() => import("@tdesign-react/chat").then((module) => module.ChatLoading), { ssr: false });

type ConversationThreadProps = {
    activeSessionId: string | null;
    errorMessage?: string;
    generationTasks: GenerationTaskSummary[];
    hasOlder: boolean;
    isFetchingOlder: boolean;
    isLoading: boolean;
    messages: ConversationTimelineMessage[];
    onApproval: (approvalId: string, toolCallId: string, decision: "approve" | "reject") => Promise<void>;
    onDeleteMessage: (messageId: string) => void;
    onLoadOlder: () => Promise<unknown>;
    onOpenActivity: (content: ActivityContent) => void;
    onReplay: (prompt: string) => void;
    onRetry: () => void;
    onSendPrompt: (prompt: string) => void;
    sessionFailure: boolean;
    submissionError?: string;
    viewer: ConversationViewer;
};

export function ConversationThread({
    activeSessionId,
    errorMessage,
    generationTasks,
    hasOlder,
    isFetchingOlder,
    isLoading,
    messages,
    onApproval,
    onDeleteMessage,
    onLoadOlder,
    onOpenActivity,
    onReplay,
    onRetry,
    onSendPrompt,
    sessionFailure,
    submissionError,
    viewer,
}: ConversationThreadProps) {
    const scrollRef = useRef<HTMLDivElement>(null);
    const nearBottomRef = useRef(true);
    const initializedSessionRef = useRef<string | null>(null);
    const prependHeightRef = useRef<number | null>(null);
    const loadingOlderRef = useRef(false);
    const streamSignature = messages
        .map((message) => `${message.id}:${message.status}:${message.contents.map(contentSignature).join(",")}`)
        .join("|");
    const generationSignature = generationTasks.map((task) => `${task.id}:${task.status}`).join("|");
    const streaming = messages.some((message) => message.status === "pending" || message.status === "streaming");
    const hasInlineFailure = messages.some((message) => message.status === "error" && Boolean(message.errorMessage));
    const timelineEntries: ConversationTimelineEntry[] = [
        ...messages.map((message, index) => ({
            index,
            kind: "message" as const,
            message,
            timestamp: timelineTimestamp(message.createdAt),
        })),
        ...generationTasks.map((task, index) => ({
            index: messages.length + index,
            kind: "generation" as const,
            task,
            timestamp: timelineTimestamp(task.createdAt),
        })),
    ].sort(compareTimelineEntries);
    const latestEntry = timelineEntries[timelineEntries.length - 1];
    const latestTaskFailure = latestEntry?.kind === "generation" && latestEntry.task.status === "failed";
    const showSessionFailure = sessionFailure && !streaming && !hasInlineFailure && !latestTaskFailure;
    const showSubmissionError = Boolean(submissionError) && !showSessionFailure && !streaming;

    useLayoutEffect(() => {
        const element = scrollRef.current;

        if (!element) {
            return;
        }
        if (initializedSessionRef.current !== activeSessionId) {
            scrollToBottom(element);
            initializedSessionRef.current = activeSessionId;
            nearBottomRef.current = true;
            prependHeightRef.current = null;
            const frame = requestAnimationFrame(() => {
                if (nearBottomRef.current) {
                    scrollToBottom(element);
                }
            });

            return () => cancelAnimationFrame(frame);
        }
        if (prependHeightRef.current !== null) {
            element.scrollTop += element.scrollHeight - prependHeightRef.current;
            prependHeightRef.current = null;
            return;
        }
        if (streaming) {
            scrollToBottom(element);
            nearBottomRef.current = true;
            const frame = requestAnimationFrame(() => scrollToBottom(element));

            return () => cancelAnimationFrame(frame);
        }
        if (nearBottomRef.current) {
            scrollToBottom(element);
            const frame = requestAnimationFrame(() => {
                if (nearBottomRef.current) {
                    scrollToBottom(element);
                }
            });

            return () => cancelAnimationFrame(frame);
        }
    }, [activeSessionId, generationSignature, generationTasks.length, messages.length, streamSignature, streaming]);

    const loadOlder = () => {
        const element = scrollRef.current;

        if (!element || loadingOlderRef.current) {
            return;
        }

        loadingOlderRef.current = true;
        prependHeightRef.current = element.scrollHeight;
        void onLoadOlder()
            .catch(() => {
                prependHeightRef.current = null;
            })
            .finally(() => {
                loadingOlderRef.current = false;
            });
    };

    const handleScroll = () => {
        const element = scrollRef.current;

        if (!element) {
            return;
        }

        nearBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 96;

        if (element.scrollTop < 72 && hasOlder && !isFetchingOlder) {
            loadOlder();
        }
    };

    if (isLoading && messages.length === 0 && generationTasks.length === 0) {
        return (
            <div className={styles.thread}>
                <div className={styles.threadState}>
                    <ChatLoading animation="moving" text="正在加载会话..." />
                </div>
            </div>
        );
    }

    if (errorMessage) {
        return (
            <div className={styles.thread}>
                <div className={styles.threadState}>
                    <Empty
                        action={
                            <Button onClick={onRetry} theme="primary">
                                重试
                            </Button>
                        }
                        description={errorMessage}
                    />
                </div>
            </div>
        );
    }

    return (
        <div
            aria-label="会话消息"
            aria-live="polite"
            className={styles.thread}
            onScroll={handleScroll}
            ref={scrollRef}
            role="log"
        >
            {messages.length === 0 && generationTasks.length === 0 && !showSessionFailure ? (
                <ConversationEmpty errorMessage={submissionError} hasSession={Boolean(activeSessionId)} />
            ) : (
                <div className={styles.threadInner}>
                    {hasOlder ? (
                        <div className={styles.loadArea}>
                            <Button loading={isFetchingOlder} onClick={loadOlder} size="small" variant="text">
                                加载更早消息
                            </Button>
                        </div>
                    ) : null}
                    {timelineEntries.map((entry) => {
                        if (entry.kind === "generation") {
                            return <ConversationGenerationTurn key={entry.task.id} task={entry.task} />;
                        }

                        const previousPrompt = previousUserPrompt(messages, entry.index);

                        return (
                            <ConversationMessage
                                canReplay={
                                    entry.message.role === "assistant" &&
                                    entry.message.status === "complete" &&
                                    Boolean(previousPrompt)
                                }
                                key={entry.message.id}
                                message={entry.message}
                                onApproval={onApproval}
                                onDelete={() => onDeleteMessage(entry.message.id)}
                                onOpenActivity={onOpenActivity}
                                onReplay={() => {
                                    if (previousPrompt) {
                                        onReplay(previousPrompt);
                                    }
                                }}
                                onSendPrompt={onSendPrompt}
                                viewer={viewer}
                            />
                        );
                    })}
                    {showSessionFailure ? (
                        <ConversationErrorNotice className={styles.sessionFailureNotice}>
                            <strong>最近一次生成失败。</strong>
                            请重新发送上一条消息或稍后重试；若没有看到消息，可在左侧删除该会话。
                        </ConversationErrorNotice>
                    ) : null}
                    {showSubmissionError ? (
                        <ConversationErrorNotice className={styles.sessionFailureNotice}>
                            <strong>上次提交失败。</strong>
                            {submissionError}
                        </ConversationErrorNotice>
                    ) : null}
                </div>
            )}
        </div>
    );
}

type ConversationTimelineEntry =
    | {
          index: number;
          kind: "message";
          message: ConversationTimelineMessage;
          timestamp?: number;
      }
    | {
          index: number;
          kind: "generation";
          task: GenerationTaskSummary;
          timestamp?: number;
      };

function timelineTimestamp(value?: string): number | undefined {
    if (!value) {
        return undefined;
    }

    const timestamp = Date.parse(value);

    return Number.isFinite(timestamp) ? timestamp : undefined;
}

function compareTimelineEntries(left: ConversationTimelineEntry, right: ConversationTimelineEntry): number {
    if (left.timestamp === undefined && right.timestamp === undefined) {
        return left.index - right.index;
    }
    if (left.timestamp === undefined) {
        return 1;
    }
    if (right.timestamp === undefined) {
        return -1;
    }
    if (left.timestamp !== right.timestamp) {
        return left.timestamp - right.timestamp;
    }

    return left.index - right.index;
}

function scrollToBottom(element: HTMLDivElement) {
    element.scrollTop = element.scrollHeight;
}

function contentSignature(content: ConversationTimelineMessage["contents"][number]): string {
    if (content.type === "markdown" || content.type === "text") {
        return String(content.data.length);
    }
    if (content.type === "thinking") {
        return String(content.data.text?.length ?? 0);
    }
    if (content.type === "toolcall") {
        return `${content.data.toolCallId}:${content.data.result ?? ""}`;
    }

    return "";
}

function previousUserPrompt(messages: ConversationTimelineMessage[], index: number): string {
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
        const message = messages[cursor];

        if (message.role === "user") {
            return messageText(message);
        }
    }

    return "";
}
