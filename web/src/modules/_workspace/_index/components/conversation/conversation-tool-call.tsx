"use client";

import { useEffect, useMemo, useState } from "react";

import type { ToolCallContent } from "@tdesign-react/chat";
import { Copy, FileText, Globe2, Image as ImageIcon, Wrench } from "lucide-react";
import { Button, Loading, Tag, Timeline, TimelineItem, Tooltip } from "tdesign-react";

import { useCopyToClipboard } from "@/hooks/ui/use-copy-to-clipboard";

type ConversationToolCallProps = {
    content: ToolCallContent;
    onApproval?: (approvalId: string, toolCallId: string, decision: "approve" | "reject") => Promise<void>;
};

const STATE_LABELS: Record<string, string> = {
    approved: "已批准",
    complete: "已完成",
    denied: "已拒绝",
    failed: "执行失败",
    pending: "等待审批",
    rejected: "已拒绝",
    started: "执行中",
    succeeded: "已完成",
};

const TOOL_LABELS: Record<string, string> = {
    generate_media: "生成内容",
    web_fetch: "读取网页",
    web_search: "联网搜索",
};

const PARAMETER_LABELS: Record<string, string> = {
    count: "数量",
    duration: "时长",
    model: "模型",
    prompt: "提示词",
    query: "查询",
    resolution: "分辨率",
    size: "尺寸",
    url: "地址",
};

const STATE_WORDS = new Set([
    "approved",
    "complete",
    "denied",
    "failed",
    "pending",
    "rejected",
    "started",
    "succeeded",
]);

type ToolCallExt = {
    approvalId?: string;
    durationMs?: number;
    error?: unknown;
    state?: string;
    startedAt?: string;
};

type ToolCallData = ToolCallContent["data"] & {
    durationMs?: number;
    error?: unknown;
    startedAt?: string;
};

export function ConversationToolCall({ content, onApproval }: ConversationToolCallProps) {
    const [deciding, setDeciding] = useState<"approve" | "reject" | null>(null);
    const [detailsOpen, setDetailsOpen] = useState(false);
    const [now, setNow] = useState(() => Date.now());
    const { copied, copy } = useCopyToClipboard();
    const data = content.data as ToolCallData;
    const ext = (content.ext ?? {}) as ToolCallExt;
    const result = stateWord(data.result) ? "" : (data.result ?? "");
    const rawState = ext.state ?? data.result;
    const state = typeof rawState === "string" && STATE_WORDS.has(rawState) ? rawState : "complete";
    const approvalId = ext.approvalId ?? "";
    const pending = state === "pending" && approvalId && onApproval;
    const executing = state === "started" || state === "approved";
    const failed = state === "denied" || state === "failed" || state === "rejected";
    const args = useMemo(() => parseRecord(data.args), [data.args]);
    const argsText = Object.keys(args).length > 0 ? pretty(data.args) : "";
    const resultText = result ? pretty(result) : "";
    const errorText = textValue(data.error) || textValue(ext.error) || (failed ? resultText : "");
    const startedAtMs = timestamp(data.startedAt ?? ext.startedAt);
    const durationMs = numberValue(data.durationMs) ?? numberValue(ext.durationMs);

    useEffect(() => {
        if (!executing || startedAtMs === undefined) {
            return;
        }

        const timer = window.setInterval(() => setNow(Date.now()), 500);
        return () => window.clearInterval(timer);
    }, [executing, startedAtMs]);

    const elapsedMs =
        durationMs ?? (executing && startedAtMs !== undefined ? Math.max(0, now - startedAtMs) : undefined);
    const tagTheme = failed ? "danger" : state === "pending" ? "warning" : executing ? "primary" : "success";
    const dotColor = failed ? "error" : state === "pending" ? "warning" : "primary";
    const displayName = TOOL_LABELS[data.toolCallName] ?? data.toolCallName ?? "工具调用";
    const parameterEntries = Object.entries(args).filter(([, value]) => value !== undefined && value !== null);
    const summary = resultSummary(data.toolCallName, result, args);
    const copyText = [argsText ? `参数：\n${argsText}` : "", resultText ? `结果：\n${resultText}` : ""]
        .filter(Boolean)
        .join("\n\n");

    const decide = async (decision: "approve" | "reject") => {
        if (!pending) {
            return;
        }

        setDeciding(decision);
        try {
            await onApproval(approvalId, data.toolCallId, decision);
        } finally {
            setDeciding(null);
        }
    };

    const handleCopy = async () => {
        if (copyText) {
            await copy(copyText);
        }
    };

    return (
        <Timeline className="w-full" theme="dot">
            <TimelineItem
                content={
                    <div className="w-full px-1 py-1 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="min-w-0 truncate font-medium text-[var(--td-text-color-primary)]">
                                {displayName}
                            </span>
                            <Tag size="small" theme={tagTheme} variant="light">
                                {STATE_LABELS[state] ?? state}
                            </Tag>
                            {executing ? (
                                <span className="flex items-center gap-1 text-xs text-[var(--td-text-color-secondary)]">
                                    <Loading size="small" />
                                    {elapsedMs === undefined ? "执行中" : formatDuration(elapsedMs)}
                                </span>
                            ) : elapsedMs !== undefined ? (
                                <span className="text-xs text-[var(--td-text-color-placeholder)]">
                                    耗时 {formatDuration(elapsedMs)}
                                </span>
                            ) : null}
                            {pending ? (
                                <span className="flex items-center gap-1">
                                    <Button
                                        loading={deciding === "approve"}
                                        onClick={() => {
                                            void decide("approve");
                                        }}
                                        size="small"
                                        theme="primary"
                                    >
                                        批准
                                    </Button>
                                    <Button
                                        loading={deciding === "reject"}
                                        onClick={() => {
                                            void decide("reject");
                                        }}
                                        size="small"
                                        theme="danger"
                                        variant="outline"
                                    >
                                        拒绝
                                    </Button>
                                </span>
                            ) : null}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-[var(--td-text-color-secondary)]">
                            {parameterEntries.length > 0 ? (
                                parameterEntries.map(([key, value]) => (
                                    <span
                                        className="inline-flex max-w-full items-center gap-1 rounded-[var(--td-radius-default)] bg-[var(--td-bg-color-secondarycontainer)] px-2 py-1"
                                        key={key}
                                        title={valueText(value)}
                                    >
                                        <span className="shrink-0 text-[var(--td-text-color-placeholder)]">
                                            {PARAMETER_LABELS[key] ?? key}
                                        </span>
                                        <span className="truncate font-medium text-[var(--td-text-color-primary)]">
                                            {truncate(valueText(value), 48)}
                                        </span>
                                    </span>
                                ))
                            ) : (
                                <span>无参数</span>
                            )}
                        </div>
                        <div
                            className={`mt-2 text-xs ${
                                failed ? "text-[var(--td-error-color-7)]" : "text-[var(--td-text-color-secondary)]"
                            }`}
                        >
                            {failed
                                ? `失败：${errorText || "工具执行失败。"}`
                                : summary || (executing ? "正在执行..." : "无结果")}
                        </div>
                        {resultText || argsText ? (
                            <div className="mt-1">
                                <Button
                                    onClick={() => setDetailsOpen((current) => !current)}
                                    size="small"
                                    variant="text"
                                >
                                    {detailsOpen ? "收起详情" : "查看详情"}
                                </Button>
                                {detailsOpen ? (
                                    <div className="mt-2 space-y-2 rounded-[var(--td-radius-default)] bg-[var(--td-bg-color-secondarycontainer)] p-2.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-medium text-[var(--td-text-color-primary)]">
                                                完整参数与结果
                                            </span>
                                            <Tooltip content={copied ? "已复制" : "复制详情"} placement="bottom">
                                                <Button
                                                    aria-label="复制工具详情"
                                                    icon={<Copy size={14} strokeWidth={1.8} />}
                                                    onClick={() => {
                                                        void handleCopy();
                                                    }}
                                                    shape="square"
                                                    size="small"
                                                    variant="text"
                                                />
                                            </Tooltip>
                                        </div>
                                        <div>
                                            <div className="mb-1 text-xs text-[var(--td-text-color-placeholder)]">
                                                参数
                                            </div>
                                            <pre className="max-h-64 overflow-auto rounded-[var(--td-radius-default)] bg-[var(--td-bg-color-container)] p-2 font-mono text-xs break-all whitespace-pre-wrap">
                                                {argsText || "无参数"}
                                            </pre>
                                        </div>
                                        <div>
                                            <div className="mb-1 text-xs text-[var(--td-text-color-placeholder)]">
                                                结果
                                            </div>
                                            <pre className="max-h-64 overflow-auto rounded-[var(--td-radius-default)] bg-[var(--td-bg-color-container)] p-2 font-mono text-xs break-all whitespace-pre-wrap">
                                                {resultText || "无结果"}
                                            </pre>
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        ) : null}
                    </div>
                }
                dot={<ToolCallIcon name={data.toolCallName} />}
                dotColor={dotColor}
                loading={executing}
            />
        </Timeline>
    );
}

function ToolCallIcon({ name }: { name: string | undefined }) {
    if (name === "web_search") {
        return <Globe2 size={14} strokeWidth={1.8} />;
    }
    if (name === "web_fetch") {
        return <FileText size={14} strokeWidth={1.8} />;
    }
    if (name === "generate_media") {
        return <ImageIcon size={14} strokeWidth={1.8} />;
    }

    return <Wrench size={14} strokeWidth={1.8} />;
}

function resultSummary(toolName: string | undefined, result: string, args: Record<string, unknown>): string {
    if (!result) {
        return "";
    }
    const parsed = parseRecord(result);
    if (toolName === "web_search") {
        const count = Array.isArray(parsed.results) ? parsed.results.length : numberValue(parsed.count);
        return count === undefined ? truncate(result, 120) : `找到 ${count} 条结果`;
    }
    if (toolName === "web_fetch") {
        const body = textValue(parsed.content) || textValue(parsed.text) || result;
        return `正文 ${body.length} 字`;
    }
    if (toolName === "generate_media") {
        return textValue(parsed.taskId) ? `任务 ${textValue(parsed.taskId)}` : truncate(result, 120);
    }
    if (textValue(args.query)) {
        return truncate(result, 120);
    }

    return truncate(result, 120);
}

function parseRecord(value: unknown): Record<string, unknown> {
    if (value && typeof value === "object" && !Array.isArray(value)) {
        return value as Record<string, unknown>;
    }
    if (typeof value !== "string" || !value.trim()) {
        return {};
    }
    try {
        const parsed: unknown = JSON.parse(value);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {};
    } catch {
        return {};
    }
}

function pretty(value: unknown): string {
    if (typeof value === "string") {
        try {
            return JSON.stringify(JSON.parse(value), null, 2);
        } catch {
            return value;
        }
    }
    if (value === undefined || value === null) {
        return "";
    }

    return JSON.stringify(value, null, 2);
}

function valueText(value: unknown): string {
    if (typeof value === "string") {
        return value;
    }
    if (typeof value === "number" || typeof value === "boolean") {
        return String(value);
    }

    return pretty(value);
}

function textValue(value: unknown): string {
    return typeof value === "string" ? value : "";
}

function numberValue(value: unknown): number | undefined {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }
    if (typeof value === "string" && value.trim()) {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : undefined;
    }

    return undefined;
}

function timestamp(value: unknown): number | undefined {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }
    if (typeof value !== "string" || !value.trim()) {
        return undefined;
    }
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? undefined : parsed;
}

function stateWord(value: unknown): boolean {
    return typeof value === "string" && STATE_WORDS.has(value);
}

function truncate(value: string, maxLength: number): string {
    return value.length > maxLength ? `${value.slice(0, maxLength)}…` : value;
}

function formatDuration(milliseconds: number): string {
    if (milliseconds < 1000) {
        return `${Math.round(milliseconds)}ms`;
    }

    return `${(milliseconds / 1000).toFixed(milliseconds < 10_000 ? 1 : 0)}s`;
}
