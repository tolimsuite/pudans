"use client";

import {
    AudioLines,
    CalendarDays,
    ClipboardCheck,
    Cloud,
    Database,
    FileText,
    Image,
    Layers2,
    type LucideIcon,
    Music2,
    Podcast,
    Presentation,
    SquarePen,
    SquarePlay,
    Table2,
} from "lucide-react";

import type { AiChatComposerFeatureKind } from "./chat-input-types";

const FEATURE_ICONS: Record<AiChatComposerFeatureKind, LucideIcon> = {
    "ai-table": Table2,
    bitable: Table2,
    board: Layers2,
    "cloud-docs": Cloud,
    image: Image,
    "knowledge-base": Database,
    map: Layers2,
    "markdown-notes": FileText,
    meetings: CalendarDays,
    "music-generation": Music2,
    podcast: Podcast,
    ppt: Presentation,
    tasks: ClipboardCheck,
    transcription: AudioLines,
    video: SquarePlay,
    writing: SquarePen,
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
