"use client";

import { type CSSProperties, useId, useState } from "react";

import type { AiQuotaBucket, AiQuotaSnapshot } from "@pudans-dev/api-client";
import { useQuery } from "@tanstack/react-query";
import { Button, Popup, Progress } from "tdesign-react";

import { INDEX_QUOTA_QUERY_KEY, getIndexQuotaSnapshot } from "../composables/_quota";
import styles from "../styles/index-quota-indicator.module.css";

const QUOTA_LIMITS = [
    { key: "fiveHour", label: "5 小时" },
    { key: "weekly", label: "每周" },
    { key: "toolCalls", label: "工具调用" },
] as const;

const QUOTA_BUCKETS = ["fiveHour", "weekly", "toolCalls", "mcp"] as const;

type QuotaState = "loading" | "live" | "unavailable" | "unconfigured";

const QUOTA_STATE_LABELS: Record<QuotaState, string> = {
    loading: "读取中",
    live: "实时额度",
    unavailable: "暂不可用",
    unconfigured: "未配置",
};

const RING_SIZE = 24;
const RING_CENTER = RING_SIZE / 2;
const RING_STROKE = 2.75;
const RING_RADIUS = RING_CENTER - RING_STROKE;

function clampPercent(value: number): number {
    return Math.min(100, Math.max(0, value));
}

function quotaHue(value: number): number {
    return Math.round(clampPercent(value) * 1.2);
}

function quotaColor(value: number): string {
    return `hsl(${quotaHue(value)} 72% 42%)`;
}

// 未配置的额度桶返回空值，让调用方显示“未配置”而非 0%。
function bucketPercent(bucket?: AiQuotaBucket): number | undefined {
    if (bucket?.configured !== true || bucket.remainingPercent === undefined) {
        return undefined;
    }
    return clampPercent(bucket.remainingPercent);
}

function hasConfiguredBucket(snapshot?: AiQuotaSnapshot): boolean {
    return QUOTA_BUCKETS.some((key) => snapshot?.[key]?.configured === true);
}

// 加载、不可用、未配置三种状态优先于重置时间，避免误导。
function quotaCaption(bucket: AiQuotaBucket | undefined, state: QuotaState): string {
    if (state === "loading") {
        return "读取中";
    }
    if (state === "unavailable") {
        return "暂不可用";
    }
    if (bucket?.configured !== true) {
        return "未配置";
    }
    return bucket.resetLabel ? `重置于 ${bucket.resetLabel}` : "重置于 --";
}

function QuotaMeter({ label, bucket, state }: { label: string; bucket?: AiQuotaBucket; state: QuotaState }) {
    const percentage = bucketPercent(bucket);

    return (
        <div className={styles.meter}>
            <div className={styles.meterHeader}>
                <span className={styles.meterLabel}>{label}</span>
                <span className={`${styles.meterValue} ${percentage === undefined ? styles.meterValueMuted : ""}`}>
                    {percentage === undefined ? "--" : `${Math.round(percentage)}%`}
                </span>
            </div>
            <Progress
                className={styles.meterProgress}
                color={percentage === undefined ? undefined : quotaColor(percentage)}
                label={false}
                percentage={percentage ?? 0}
                strokeWidth={5}
                theme="line"
                trackColor="var(--quota-track)"
            />
            <span className={styles.meterReset}>{quotaCaption(bucket, state)}</span>
        </div>
    );
}

export function IndexQuotaIndicator() {
    const [open, setOpen] = useState(false);
    const panelId = useId();
    const quotaQuery = useQuery({
        queryFn: getIndexQuotaSnapshot,
        queryKey: INDEX_QUOTA_QUERY_KEY,
        refetchOnWindowFocus: true,
        staleTime: 30_000,
    });
    const resolvedSnapshot = quotaQuery.data;
    const state: QuotaState = quotaQuery.isPending
        ? "loading"
        : hasConfiguredBucket(resolvedSnapshot)
          ? "live"
          : quotaQuery.isError
            ? "unavailable"
            : "unconfigured";
    const remainingPercents = [
        ...QUOTA_LIMITS.map(({ key }) => bucketPercent(resolvedSnapshot?.[key])),
        bucketPercent(resolvedSnapshot?.mcp),
    ].filter((value): value is number => value !== undefined);
    const ringPercent = remainingPercents.length > 0 ? Math.min(...remainingPercents) : undefined;
    const ringStyle = { "--quota-hue": quotaHue(ringPercent ?? 0) } as CSSProperties;
    const triggerLabel =
        state === "live" && ringPercent !== undefined
            ? `剩余额度，${Math.round(ringPercent)}%`
            : `剩余额度，${QUOTA_STATE_LABELS[state]}`;
    const mcpPercentage = bucketPercent(resolvedSnapshot?.mcp);

    const panel = (
        <div aria-label="剩余额度详情" className={styles.panel} id={panelId} role="dialog">
            <div className={styles.header}>
                <span className={styles.title}>剩余额度</span>
                <span className={styles.status}>
                    <span
                        aria-hidden
                        className={`${styles.statusDot} ${
                            state === "live"
                                ? styles.statusDotLive
                                : state === "unavailable"
                                  ? styles.statusDotUnavailable
                                  : ""
                        }`}
                    />
                    {QUOTA_STATE_LABELS[state]}
                </span>
            </div>

            <div className={styles.limits}>
                {QUOTA_LIMITS.map(({ key, label }) => (
                    <QuotaMeter key={key} bucket={resolvedSnapshot?.[key]} label={label} state={state} />
                ))}
            </div>

            <div aria-hidden className={styles.divider} />

            <div className={styles.mcp}>
                <div className={styles.mcpHeader}>
                    <span className={styles.mcpLabel}>DANS MCP</span>
                    <span
                        className={`${styles.meterValue} ${mcpPercentage === undefined ? styles.meterValueMuted : ""}`}
                    >
                        {mcpPercentage === undefined ? "--" : `${Math.round(mcpPercentage)}%`}
                    </span>
                </div>
                <Progress
                    className={styles.meterProgress}
                    color={mcpPercentage === undefined ? undefined : quotaColor(mcpPercentage)}
                    label={false}
                    percentage={mcpPercentage ?? 0}
                    strokeWidth={5}
                    theme="line"
                    trackColor="var(--quota-track)"
                />
                <span className={styles.meterReset}>{quotaCaption(resolvedSnapshot?.mcp, state)}</span>
            </div>
        </div>
    );

    return (
        <Popup
            content={panel}
            destroyOnClose
            onVisibleChange={setOpen}
            overlayClassName={styles.popup}
            placement="bottom-right"
            showArrow={false}
            trigger="hover"
            visible={open}
        >
            <Button
                aria-controls={panelId}
                aria-expanded={open}
                aria-haspopup="dialog"
                aria-label={triggerLabel}
                className={`${styles.trigger} ${open ? styles.triggerOpen : ""}`}
                onBlur={() => setOpen(false)}
                onFocus={() => setOpen(true)}
                shape="square"
                type="button"
                variant="text"
            >
                <svg
                    aria-hidden
                    className={styles.ring}
                    height={RING_SIZE}
                    viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                    width={RING_SIZE}
                >
                    <circle
                        className={styles.ringTrack}
                        cx={RING_CENTER}
                        cy={RING_CENTER}
                        fill="none"
                        r={RING_RADIUS}
                        strokeWidth={RING_STROKE}
                    />
                    <circle
                        className={`${styles.ringValue} ${ringPercent === undefined ? styles.ringValueIdle : ""}`}
                        cx={RING_CENTER}
                        cy={RING_CENTER}
                        fill="none"
                        pathLength={100}
                        r={RING_RADIUS}
                        strokeDasharray={100}
                        strokeDashoffset={100 - (ringPercent ?? 0)}
                        strokeWidth={RING_STROKE}
                        style={ringStyle}
                        transform={`rotate(-90 ${RING_CENTER} ${RING_CENTER})`}
                    />
                </svg>
            </Button>
        </Popup>
    );
}
