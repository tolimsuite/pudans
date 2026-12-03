"use client";

import { AiEditIcon, AiImageIcon, AiVideoIcon, ChatIcon, SoundIcon } from "tdesign-icons-react";

import type { AiToolKey } from "../composables/_tool-catalog";

const TOOL_ICONS = {
    edit_image: AiEditIcon,
    generate_image: AiImageIcon,
    generate_text: ChatIcon,
    generate_tts: SoundIcon,
    generate_video: AiVideoIcon,
} as const;

export function AiToolIcon({ size = 20, toolKey }: { size?: number; toolKey: AiToolKey }) {
    const Icon = TOOL_ICONS[toolKey];

    return <Icon size={size} />;
}
