"use client";

import { FileText, Image, type LucideIcon, Podcast, Sparkles, SquarePlay } from "lucide-react";

import type { AiChatComposerFeatureKind } from "./chat-input-types";

const FEATURE_ICONS: Record<AiChatComposerFeatureKind, LucideIcon> = {
    document: FileText,
    image: Image,
    podcast: Podcast,
    skill: Sparkles,
    video: SquarePlay,
};

type ChatInputFeatureIconProps = {
    className?: string;
    kind: AiChatComposerFeatureKind;
    size?: number;
    strokeWidth?: number;
};

export function ChatInputFeatureIcon({ className, kind, size = 16, strokeWidth = 1.8 }: ChatInputFeatureIconProps) {
    const Icon = FEATURE_ICONS[kind];

    return <Icon aria-hidden className={className} size={size} strokeWidth={strokeWidth} />;
}
