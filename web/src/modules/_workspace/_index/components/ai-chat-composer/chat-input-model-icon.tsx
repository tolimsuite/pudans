"use client";

import { Sparkles } from "lucide-react";
import { type BrandIconFn, Deepseek, Minimax, Qwen } from "reicon-brands";

import styles from "../../styles/ai-chat-composer.module.css";

type ChatInputModelIconProps = {
    provider: string;
};

const BRAND_ICONS: Record<string, BrandIconFn> = {
    dashscope: Qwen,
    deepseek: Deepseek,
    minimax: Minimax,
    qianwen: Qwen,
};

export function ChatInputModelIcon({ provider }: ChatInputModelIconProps) {
    const normalized = provider.trim().toLowerCase();
    const brandIcon = BRAND_ICONS[normalized];

    if (brandIcon) {
        return (
            <span
                aria-hidden
                className={styles.modelBrandIcon}
                dangerouslySetInnerHTML={{ __html: brandIcon.toSvg({ color: "currentColor", size: 16 }) }}
            />
        );
    }

    return <Sparkles size={16} strokeWidth={1.6} />;
}
