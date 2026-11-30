"use client";

import { useMemo } from "react";

import styles from "../styles/explore-view.module.css";

const DEFAULT_BAR_COUNT = 56;

type ExploreWaveformProps = {
    active?: boolean;
    barCount?: number;
    seed?: number | null;
};

// 用固定种子生成波形高度，避免每次渲染出现随机跳动
function waveformHeights(seed: number, barCount: number): number[] {
    let state = (seed || 1) * 9301 + 49297;

    return Array.from({ length: barCount }, (_, index) => {
        state = (state * 9301 + 49297) % 233280;
        const envelope = Math.sin(((index + 0.5) / barCount) * Math.PI) * 0.55 + 0.45;

        return Math.round(14 + (state / 233280) * envelope * 76);
    });
}

export function ExploreWaveform({ active = false, barCount = DEFAULT_BAR_COUNT, seed = 1 }: ExploreWaveformProps) {
    const heights = useMemo(() => waveformHeights(seed ?? 1, barCount), [barCount, seed]);

    return (
        <span aria-hidden className={`${styles.waveform} ${active ? styles.waveformActive : ""}`}>
            {heights.map((height, index) => (
                <span
                    className={styles.waveBar}
                    key={`${height}-${index}`}
                    style={{ animationDelay: `${index * 24}ms`, height: `${height}%` }}
                />
            ))}
        </span>
    );
}
