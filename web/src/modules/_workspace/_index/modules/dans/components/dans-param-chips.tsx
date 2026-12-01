"use client";

import type { AiChatComposerFeatureParams } from "../../../components/ai-chat-composer/chat-input-types";
import styles from "../styles/dans.module.css";

type DansParamChipsProps = {
    params: AiChatComposerFeatureParams;
};

export function DansParamChips({ params }: DansParamChipsProps) {
    const chips = [
        params.model,
        params.resolution,
        params.size,
        params.duration,
        params.ratio,
        params.quantity ? `${params.quantity} 张` : null,
        params.voice,
    ].filter((chip): chip is string => Boolean(chip));

    if (chips.length === 0) {
        return null;
    }

    return (
        <div className={styles.paramList}>
            {chips.map((chip) => (
                <span className={styles.paramChip} key={chip}>
                    {chip}
                </span>
            ))}
        </div>
    );
}
