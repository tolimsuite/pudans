"use client";

import { formatSimulatedRecordingTime } from "@/demo/_demo-composer-data";
import { modelLabelOf } from "@/demo/_demo-model-registry";

import type { AiChatComposerFeatureParams } from "../../../components/ai-chat-composer/chat-input-types";
import styles from "../styles/dans.module.css";

type DansParamChipsProps = {
    params: AiChatComposerFeatureParams;
    recordingSeconds: number | null;
};

export function DansParamChips({ params, recordingSeconds }: DansParamChipsProps) {
    const chips = [
        modelLabelOf(params.model),
        params.resolution,
        params.size,
        params.duration,
        params.ratio,
        params.quantity ? `${params.quantity} 张` : null,
        params.voice,
        recordingSeconds === null ? null : `录音 ${formatSimulatedRecordingTime(recordingSeconds)}`,
    ].filter((chip): chip is string => Boolean(chip));

    if (chips.length === 0) {
        return null;
    }

    return (
        <div className={styles.mockParamList}>
            {chips.map((chip) => (
                <span className={styles.mockParamChip} key={chip}>
                    {chip}
                </span>
            ))}
        </div>
    );
}
