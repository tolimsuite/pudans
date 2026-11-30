"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import type { ActivityContent } from "@tdesign-react/chat";
import { AddIcon, ChatIcon } from "tdesign-icons-react";
import { Button, MessagePlugin } from "tdesign-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { useConsoleSession } from "@/modules/_workspace/_console/composables/_session";
import { INDEX_PAGE_KEYS, indexPageHref } from "@/routes/(_workspace)/(_index)/paths";

import { AiChatComposer } from "../ai-chat-composer";
import type { AiChatComposerRequest } from "../ai-chat-composer/chat-input-types";
import type { ConversationController } from "../../composables/_conversation-controller";
import { saveDansComposerPrefill } from "../../composables/_dans-prefill";
import { ConversationActivityPanel } from "./conversation-activity-panel";
import { ConversationSessionTabs } from "./conversation-session-tabs";
import { ConversationThread } from "./conversation-thread";
import styles from "./conversation.module.css";

type ConversationShellProps = {
    controller: ConversationController;
};

export function ConversationShell({ controller }: ConversationShellProps) {
    const router = useRouter();
    const sessionQuery = useConsoleSession();
    const viewerName = sessionQuery.data?.displayName || sessionQuery.data?.username || "当前用户";
    const [selectedActivity, setSelectedActivity] = useState<{
        content: ActivityContent;
        sessionId: string | null;
    } | null>(null);
    const [dismissedActivity, setDismissedActivity] = useState<string | null>(null);
    const latestActivity = controller.latestActivity;
    const activityKey = latestActivity ? activityIdentity(latestActivity) : null;
    const manuallySelectedActivity =
        selectedActivity?.sessionId === controller.activeSessionId ? selectedActivity.content : null;
    const activity =
        manuallySelectedActivity ?? (latestActivity && activityKey !== dismissedActivity ? latestActivity : null);
    const messagesError =
        controller.messages.length === 0 ? (controller.messagesError ?? controller.activeSessionError) : undefined;
    const activeTitle =
        controller.activeSession?.title?.trim() || (controller.activeSessionId ? "未命名会话" : "新对话");

    const startNewConversation = () => {
        router.push(indexPageHref(INDEX_PAGE_KEYS.dans));
    };

    const sendPrompt = (prompt: string) => {
        void controller.send({ files: [], prompt }).catch((error: unknown) => {
            MessagePlugin.error(consoleErrorMessage(error, error instanceof Error ? error.message : "消息发送失败。"));
        });
    };

    const submitComposer = async (request: AiChatComposerRequest) => {
        const capsule = request.capsule;

        if (capsule?.kind === "image" || capsule?.kind === "video") {
            saveDansComposerPrefill({
                capsule,
                id: `conversation-remix-${capsule.kind}`,
                params: request.params,
                prompt: request.prompt,
            });
            router.push(indexPageHref(INDEX_PAGE_KEYS.dans));
            return;
        }
        if (capsule) {
            MessagePlugin.info("该生成能力请在 DANS 中使用。");
            return;
        }

        try {
            await controller.send({
                files: request.files,
                modelId: request.modelId,
                prompt: request.prompt,
                reasoning: request.reasoning,
            });
        } catch (error) {
            MessagePlugin.error(consoleErrorMessage(error, error instanceof Error ? error.message : "消息发送失败。"));
            throw error;
        }
    };

    const decideApproval = async (approvalId: string, toolCallId: string, decision: "approve" | "reject") => {
        try {
            await controller.decideApproval(approvalId, toolCallId, decision);
        } catch (error) {
            MessagePlugin.error(consoleErrorMessage(error, error instanceof Error ? error.message : "工具审批失败。"));
        }
    };

    return (
        <section aria-labelledby="conversation-title" className={styles.page}>
            <header className={styles.header}>
                <div className={styles.headerIdentity}>
                    <span className={styles.headerIcon}>
                        <ChatIcon size={18} />
                    </span>
                    <div className={styles.headerText}>
                        <h1 className={styles.title} id="conversation-title">
                            {activeTitle}
                        </h1>
                        <div className={styles.subtitle}>
                            {controller.activeSessionId ? "当前工作区会话" : "发送第一条消息后自动保存会话"}
                        </div>
                    </div>
                </div>
                <div className={styles.headerActions}>
                    <Button icon={<AddIcon />} onClick={startNewConversation} theme="primary" variant="outline">
                        新建会话
                    </Button>
                </div>
            </header>

            <ConversationSessionTabs
                activeSessionId={controller.activeSessionId}
                onClose={controller.closeSession}
                onCreate={startNewConversation}
                onSelect={controller.selectSession}
                sessions={controller.tabs}
            />

            <div className={styles.body}>
                <div className={styles.main}>
                    <ConversationThread
                        activeSessionId={controller.activeSessionId}
                        errorMessage={messagesError ? consoleErrorMessage(messagesError) : undefined}
                        hasOlder={controller.hasOlder}
                        isFetchingOlder={controller.isFetchingOlder}
                        isLoading={controller.isLoadingMessages}
                        messages={controller.messages}
                        onApproval={decideApproval}
                        onLoadOlder={controller.loadOlder}
                        onOpenActivity={(content) => {
                            setDismissedActivity(null);
                            setSelectedActivity({
                                content,
                                sessionId: controller.activeSessionId,
                            });
                        }}
                        onReplay={(prompt) => {
                            void controller.send({ files: [], prompt }).catch((error: unknown) => {
                                MessagePlugin.error(
                                    consoleErrorMessage(
                                        error,
                                        error instanceof Error ? error.message : "重新生成失败。",
                                    ),
                                );
                            });
                        }}
                        onRetry={controller.reloadMessages}
                        onSendPrompt={sendPrompt}
                        viewer={{
                            avatar: sessionQuery.data?.avatar,
                            name: viewerName,
                        }}
                    />
                    <div className={styles.composerDock}>
                        <div className={styles.composerInner}>
                            <AiChatComposer
                                disabled={Boolean(controller.activePhase)}
                                onSubmit={submitComposer}
                                onStop={controller.stop}
                                running={controller.running}
                                submittingLabel={controller.submissionLabel}
                                variant="chat"
                            />
                        </div>
                    </div>
                </div>
                {activity ? (
                    <ConversationActivityPanel
                        activity={activity}
                        onClose={() => {
                            setDismissedActivity(activityKey);
                            setSelectedActivity(null);
                        }}
                    />
                ) : null}
            </div>
        </section>
    );
}

function activityIdentity(activity: ActivityContent): string {
    return `${activity.data.activityType}:${activity.data.messageId ?? "current"}`;
}
