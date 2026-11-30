"use client";

import { useEffect, useRef, useState } from "react";

import { GraphicDesignTwo } from "@icon-park/react";
import type { MemoryRetrievalResult, MemoryRetrievedItem, MemorySource } from "@pudans-dev/api-client";
import { useMutation } from "@tanstack/react-query";
import { type TdChatSenderParams } from "@tdesign-react/chat";
import { CloseIcon, DataBaseIcon, LightbulbIcon } from "tdesign-icons-react";
import { Button, Loading } from "tdesign-react";

import { useThemeSync } from "@/hooks/ui/use-theme-sync";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatCount, formatDateTime } from "@/modules/_workspace/_console/composables/_format";

import { ChatSenderWithSlots } from "../../../components/chat-sender-with-slots";
import {
    type UnderstandingDimensionView,
    formatConfidence,
    memoryNamespaceLabel,
    memorySourceKindLabel,
    memorySourceStatusLabel,
    memoryTypeLabel,
    memoryWarningLabel,
    queryUnderstandingMemories,
} from "../composables/_understanding";
import styles from "../styles/deep-understanding.module.css";

const DANS_ICON_COLORS: Record<"light" | "dark", [string, string]> = {
    dark: ["#9ca4ff", "#fff191"],
    light: ["#5f67e8", "#e0b634"],
};

const DIALOGUE_PROMPTS = [
    {
        icon: <LightbulbIcon size={14} />,
        prompt: "我在这个工作区的偏好是什么？",
    },
    {
        icon: <DataBaseIcon size={14} />,
        prompt: "哪些事实会影响接下来的创作？",
    },
] as const;

type MemoryCardProps = {
    dimensions: readonly UnderstandingDimensionView[];
    item: MemoryRetrievedItem;
};

type EvidenceListProps = {
    evidence: readonly MemorySource[];
    linkedSourceIds: ReadonlySet<string>;
};

type RetrievalResultProps = {
    dimensions: readonly UnderstandingDimensionView[];
    result: MemoryRetrievalResult;
};

type AssistantPrompt = (typeof DIALOGUE_PROMPTS)[number];

function formatScore(value?: number): string {
    return value === undefined || !Number.isFinite(value) ? "—" : value.toFixed(3);
}

function retrievalModeLabel(vectorUsed?: boolean): string {
    if (vectorUsed === true) {
        return "向量 + 词法";
    }

    if (vectorUsed === false) {
        return "词法检索";
    }

    return "检索模式未知";
}

function MemoryCard({ dimensions, item }: MemoryCardProps) {
    const content = item.content?.trim();
    const summary = item.summary?.trim() || content || "暂无摘要";
    const namespaceClass =
        item.namespace === "pool"
            ? styles.namespacePool
            : item.namespace === "personal"
              ? styles.namespacePersonal
              : styles.namespaceUnknown;

    return (
        <article className={styles.memoryCard}>
            <header className={styles.memoryCardHeader}>
                <span className={`${styles.namespaceBadge} ${namespaceClass}`}>
                    {memoryNamespaceLabel(item.namespace)}
                </span>
                <span className={styles.memoryCardType}>{memoryTypeLabel(item.memoryType, dimensions)}</span>
                {item.layer ? <span className={styles.memoryLayer}>{item.layer}</span> : null}
            </header>
            <p className={styles.memorySummary} title={content && content !== summary ? content : summary}>
                {summary}
            </p>
            <footer className={styles.memoryCardFooter}>
                <span>置信度 {formatConfidence(item.confidence)}</span>
                <span>排序分 {formatScore(item.score)}</span>
            </footer>
        </article>
    );
}

function EvidenceList({ evidence, linkedSourceIds }: EvidenceListProps) {
    return (
        <section aria-labelledby="understanding-evidence-title" className={styles.evidenceBlock}>
            <header className={styles.evidenceHeader}>
                <span id="understanding-evidence-title">最近来源证据</span>
                <small>当前用户最近 {formatCount(evidence.length)} 条来源记录，并非单条记忆的判定依据。</small>
            </header>
            <div className={styles.evidenceList}>
                {evidence.map((source, index) => {
                    const linked = Boolean(source.id && linkedSourceIds.has(source.id));
                    const copy = source.contentSummary?.trim() || "暂无来源摘要";
                    const status = source.status ? memorySourceStatusLabel(source.status) : null;

                    return (
                        <article className={styles.evidenceItem} key={source.id ?? `${source.sourceKind}-${index}`}>
                            <header className={styles.evidenceItemHeader}>
                                <span className={styles.evidenceKind}>{memorySourceKindLabel(source.sourceKind)}</span>
                                {linked ? <span className={styles.evidenceLinked}>关联</span> : null}
                            </header>
                            <p className={styles.evidenceCopy} title={copy}>
                                {copy}
                            </p>
                            <small className={styles.evidenceMeta}>
                                {formatDateTime(source.occurredAt ?? source.createdAt)}
                                {status ? ` · ${status}` : ""}
                            </small>
                        </article>
                    );
                })}
            </div>
        </section>
    );
}

function RetrievalResult({ dimensions, result }: RetrievalResultProps) {
    const items = result.items ?? [];
    const warnings = Array.from(new Set((result.warnings ?? []).map(memoryWarningLabel)));
    const evidence = result.evidence ?? [];
    const linkedSourceIds = new Set(items.flatMap((item) => item.sourceIds ?? []));

    return (
        <div className={styles.retrievalResult}>
            <div className={styles.retrievalSummary}>
                <span>{formatCount(items.length)} 条命中</span>
                <span>{retrievalModeLabel(result.vectorUsed)}</span>
                {result.estimatedTokens !== undefined ? (
                    <span>约 {formatCount(result.estimatedTokens)} tokens</span>
                ) : null}
            </div>

            {warnings.length > 0 ? (
                <div className={styles.retrievalWarnings} role="status">
                    {warnings.map((warning) => (
                        <p key={warning}>{warning}</p>
                    ))}
                </div>
            ) : null}

            {items.length > 0 ? (
                <div className={styles.memoryList}>
                    {items.map((item, index) => (
                        <MemoryCard
                            dimensions={dimensions}
                            item={item}
                            key={item.memoryId ?? `${item.namespace}-${index}`}
                        />
                    ))}
                </div>
            ) : (
                <div className={styles.retrievalEmpty}>
                    <strong>未检索到相关记忆</strong>
                    <small>可以换一个更具体的问题，或补充当前工作区的创作背景。</small>
                </div>
            )}

            {evidence.length > 0 ? <EvidenceList evidence={evidence} linkedSourceIds={linkedSourceIds} /> : null}
        </div>
    );
}

type PromptButtonProps = {
    item: AssistantPrompt;
    onSelect: (prompt: string) => void;
};

function PromptButton({ item, onSelect }: PromptButtonProps) {
    return (
        <button className={styles.promptButton} onClick={() => onSelect(item.prompt)} type="button">
            <span aria-hidden className={styles.promptIcon}>
                {item.icon}
            </span>
            {item.prompt}
        </button>
    );
}

export function FloatingUnderstandingAssistant({ dimensions }: { dimensions: readonly UnderstandingDimensionView[] }) {
    const [open, setOpen] = useState(false);
    const [value, setValue] = useState("");
    const [lastQuery, setLastQuery] = useState("");
    const senderRef = useRef<HTMLElement>(null);
    const launcherRef = useRef<HTMLButtonElement>(null);
    const hasOpenedRef = useRef(false);
    const { isDark } = useThemeSync();
    const dansIconColors = DANS_ICON_COLORS[isDark ? "dark" : "light"];
    const retrieval = useMutation({
        mutationFn: queryUnderstandingMemories,
    });

    useEffect(() => {
        if (!open) {
            return;
        }

        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                setOpen(false);
            }
        };

        document.addEventListener("keydown", closeOnEscape);

        return () => document.removeEventListener("keydown", closeOnEscape);
    }, [open]);

    useEffect(() => {
        if (open) {
            hasOpenedRef.current = true;
            const frame = requestAnimationFrame(() => senderRef.current?.focus());

            return () => cancelAnimationFrame(frame);
        }

        if (hasOpenedRef.current) {
            hasOpenedRef.current = false;
            launcherRef.current?.focus();
        }
    }, [open]);

    const selectPrompt = (prompt: string) => {
        setValue(prompt);
        requestAnimationFrame(() => senderRef.current?.focus());
    };

    const submit = (rawPrompt: string) => {
        const prompt = rawPrompt.trim();

        if (!prompt || retrieval.isPending) {
            return;
        }

        setLastQuery(prompt);
        setValue("");
        retrieval.mutate(prompt);
    };

    const retry = () => {
        if (lastQuery && !retrieval.isPending) {
            retrieval.mutate(lastQuery);
        }
    };

    const assistantStatus = retrieval.isPending
        ? { className: styles.assistantStatusPending, label: "检索中" }
        : retrieval.isError
          ? { className: styles.assistantStatusError, label: "检索失败" }
          : retrieval.isSuccess
            ? {
                  className: styles.assistantStatusReady,
                  label: `${formatCount(retrieval.data?.items?.length ?? 0)} 条命中`,
              }
            : { className: "", label: "记忆检索" };

    return (
        <>
            {open ? (
                <section
                    aria-labelledby="understanding-assistant-title"
                    aria-modal="false"
                    className={styles.assistantPanel}
                    id="understanding-assistant-panel"
                    role="dialog"
                >
                    <header className={styles.assistantHeader}>
                        <span className={styles.assistantIdentity}>
                            <span className={styles.assistantAvatar}>
                                <GraphicDesignTwo fill={dansIconColors} size={19} strokeWidth={3.4} theme="two-tone" />
                            </span>
                            <span>
                                <strong id="understanding-assistant-title">认知中枢</strong>
                                <small>DANS · 记忆检索</small>
                            </span>
                        </span>
                        <span className={styles.assistantHeaderActions}>
                            <span
                                aria-live="polite"
                                className={`${styles.assistantStatus}${
                                    assistantStatus.className ? ` ${assistantStatus.className}` : ""
                                }`}
                            >
                                {assistantStatus.label}
                            </span>
                            <button
                                aria-label="收起认知中枢"
                                className={styles.assistantClose}
                                onClick={() => setOpen(false)}
                                type="button"
                            >
                                <CloseIcon size={16} />
                            </button>
                        </span>
                    </header>

                    <div className={styles.assistantBody}>
                        {lastQuery ? (
                            <div className={styles.dialogueExchange} key={lastQuery}>
                                <div className={styles.userPrompt}>{lastQuery}</div>
                                {retrieval.isPending ? (
                                    <div className={styles.retrievalPending}>
                                        <Loading loading size="16px" />
                                        <span>正在检索当前工作区的个人记忆</span>
                                    </div>
                                ) : retrieval.isError ? (
                                    <div className={styles.retrievalError} role="alert">
                                        <strong>理解记忆检索失败</strong>
                                        <p>{consoleErrorMessage(retrieval.error, "理解记忆检索失败，请稍后重试。")}</p>
                                        <Button onClick={retry} size="small" variant="outline">
                                            重新检索
                                        </Button>
                                    </div>
                                ) : retrieval.isSuccess && retrieval.data ? (
                                    <RetrievalResult dimensions={dimensions} result={retrieval.data} />
                                ) : null}
                            </div>
                        ) : (
                            <div className={styles.assistantEmpty}>
                                <span className={styles.assistantEmptyIcon}>
                                    <GraphicDesignTwo
                                        fill={dansIconColors}
                                        size={27}
                                        strokeWidth={3.2}
                                        theme="two-tone"
                                    />
                                </span>
                                <strong>检索 DANS 已记录的记忆</strong>
                                <p>输入问题后，将检索当前工作区的个人记忆，并列出命中记录和最近来源证据。</p>
                                <div aria-label="检索示例" className={styles.promptList}>
                                    {DIALOGUE_PROMPTS.map((item) => (
                                        <PromptButton item={item} key={item.prompt} onSelect={selectPrompt} />
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    <div className={styles.assistantComposer}>
                        <ChatSenderWithSlots
                            actions={["send"]}
                            autosize={{ maxRows: 4, minRows: 1 }}
                            className={styles.assistantSender}
                            onChange={(event) => setValue(event.detail)}
                            onSend={(event: CustomEvent<TdChatSenderParams>) => submit(event.detail.value)}
                            placeholder="输入问题，检索记忆与来源证据..."
                            ref={senderRef}
                            value={value}
                        />
                    </div>
                </section>
            ) : null}

            <button
                aria-controls="understanding-assistant-panel"
                aria-expanded={open}
                aria-label={open ? "收起认知中枢" : "打开认知中枢"}
                className={`${styles.assistantLauncher} ${open ? styles.assistantLauncherOpen : ""}`}
                onClick={() => setOpen((current) => !current)}
                ref={launcherRef}
                title="认知中枢"
                type="button"
            >
                <span aria-hidden className={styles.assistantPulse} />
                <GraphicDesignTwo fill={dansIconColors} size={30} strokeWidth={3.2} theme="two-tone" />
            </button>
        </>
    );
}
