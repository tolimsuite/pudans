"use client";

import { useEffect, useRef, useState } from "react";

import { Button, MessagePlugin, Popup, Progress, Tooltip } from "tdesign-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";

import { compactConversationContext } from "../../composables/_conversation";
import { useConversationContext } from "../../composables/_conversation-context";
import { formatConversationTokens } from "./conversation-utils";
import styles from "./conversation.module.css";

type ConversationContextIndicatorProps = {
    onCompacted?: () => void;
    running: boolean;
    sessionId: string | null;
};

const PART_LABELS: Record<string, string> = {
    attachments: "附件",
    history: "历史消息",
    summary: "压缩摘要",
    system: "系统提示",
    tools: "工具声明",
};

export function ConversationContextIndicator({ onCompacted, running, sessionId }: ConversationContextIndicatorProps) {
    const contextQuery = useConversationContext(sessionId, running);
    const [open, setOpen] = useState(false);
    const [compacting, setCompacting] = useState(false);
    const previousRunning = useRef(running);
    const context = contextQuery.data;
    const contextWindow = context?.contextWindow;

    useEffect(() => {
        if (previousRunning.current && !running) {
            void contextQuery.refetch();
        }
        previousRunning.current = running;
    }, [contextQuery, running]);

    if (!sessionId || !context || contextQuery.isError || !contextWindow) {
        return null;
    }

    const percent = contextPercent(context);
    const color =
        percent > 85 ? "var(--td-error-color)" : percent >= 60 ? "var(--td-warning-color)" : "var(--td-brand-color)";
    const tooltip = `上下文 ${percent}% · ${formatConversationTokens(context.usedTokens)} / ${formatConversationTokens(
        contextWindow,
    )} tokens`;

    const compact = async () => {
        if (!sessionId || compacting || running) {
            return;
        }

        setCompacting(true);
        try {
            await compactConversationContext(sessionId);
            await contextQuery.refetch();
            onCompacted?.();
            setOpen(false);
            MessagePlugin.success("上下文压缩完成");
        } catch (error) {
            MessagePlugin.error(
                consoleErrorMessage(error, error instanceof Error ? error.message : "上下文压缩失败。"),
            );
        } finally {
            setCompacting(false);
        }
    };

    const panel = (
        <div aria-label="上下文用量详情" className={styles.contextPanel} role="dialog">
            <div className={styles.contextPanelHeader}>
                <span className={styles.contextPanelTitle}>上下文用量</span>
                <span className={styles.contextPanelMeta}>
                    {formatConversationTokens(context.usedTokens)} / {formatConversationTokens(contextWindow)} tokens
                </span>
            </div>
            <Progress
                className={styles.contextPanelProgress}
                color={color}
                label={<span className={styles.contextPanelPercent}>{percent}%</span>}
                percentage={percent}
                strokeWidth={8}
                theme="line"
                trackColor="var(--td-component-stroke)"
            />
            <div className={styles.contextParts}>
                {context.parts.map((part) => (
                    <div className={styles.contextPartRow} key={part.kind}>
                        <span className={styles.contextPartLabel}>
                            {PART_LABELS[part.kind] ?? part.kind}
                            {part.items > 0 ? ` · ${part.items} 项` : ""}
                        </span>
                        <span className={styles.contextPartValue}>{formatConversationTokens(part.tokens)} tokens</span>
                        <span className={styles.contextPartBar}>
                            <span
                                style={{
                                    width: `${contextWindow ? Math.min(100, Math.round((part.tokens / contextWindow) * 100)) : 0}%`,
                                }}
                            />
                        </span>
                    </div>
                ))}
            </div>
            <Button
                block
                disabled={running || compacting}
                loading={compacting}
                onClick={() => {
                    void compact();
                }}
                theme="primary"
            >
                立即压缩上下文
            </Button>
            {running ? <p className={styles.contextPanelHint}>会话运行中，结束后可手动压缩。</p> : null}
        </div>
    );

    return (
        <Tooltip content={tooltip} placement="bottom">
            <span className={styles.contextTriggerWrap}>
                <Popup
                    content={panel}
                    destroyOnClose
                    onVisibleChange={setOpen}
                    overlayClassName={styles.contextPopup}
                    placement="bottom-right"
                    showArrow={false}
                    trigger="click"
                    visible={open}
                >
                    <Button
                        aria-expanded={open}
                        aria-haspopup="dialog"
                        aria-label={tooltip}
                        className={styles.contextIndicatorButton}
                        shape="square"
                        variant="text"
                    >
                        <Progress
                            color={color}
                            label={<span className={styles.contextRingLabel}>{percent}%</span>}
                            percentage={percent}
                            size={34}
                            strokeWidth={3}
                            theme="circle"
                            trackColor="var(--td-component-stroke)"
                        />
                    </Button>
                </Popup>
            </span>
        </Tooltip>
    );
}

function contextPercent(context: { contextWindow?: number | null; ratio: number; usedTokens: number }): number {
    const ratio =
        Number.isFinite(context.ratio) && context.ratio > 0
            ? context.ratio <= 1
                ? context.ratio * 100
                : context.ratio
            : context.contextWindow
              ? (context.usedTokens / context.contextWindow) * 100
              : 0;

    return Math.max(0, Math.min(100, Math.round(ratio)));
}
