"use client";

import { ChatBubbleIcon, StarIcon, UploadIcon } from "tdesign-icons-react";
import { Tag } from "tdesign-react";

import { assetSourceLabel } from "../composables/_library-data";
import styles from "../styles/assets-view.module.css";

const SOURCE_PRESETS = {
    chat: {
        Icon: ChatBubbleIcon,
        tagTheme: "success",
        tone: styles.assetSourceChat,
    },
    creation: {
        Icon: StarIcon,
        tagTheme: "primary",
        tone: styles.assetSourceCreation,
    },
    generation: {
        Icon: StarIcon,
        tagTheme: "primary",
        tone: styles.assetSourceCreation,
    },
    upload: {
        Icon: UploadIcon,
        tagTheme: "default",
        tone: styles.assetSourceUpload,
    },
} as const;

type SourcePreset = (typeof SOURCE_PRESETS)[keyof typeof SOURCE_PRESETS];

type AssetSourceBadgeProps = {
    shifted?: boolean;
    source?: string | null;
};

type AssetSourceIconProps = {
    size?: number;
    source?: string | null;
};

function sourcePreset(source?: string | null): SourcePreset {
    return source && source in SOURCE_PRESETS
        ? SOURCE_PRESETS[source as keyof typeof SOURCE_PRESETS]
        : SOURCE_PRESETS.upload;
}

export function AssetSourceBadge({ shifted = false, source }: AssetSourceBadgeProps) {
    const { tagTheme } = sourcePreset(source);

    return (
        <Tag
            className={`${styles.assetSourceBadge} ${shifted ? styles.assetSourceBadgeShifted : ""}`}
            icon={<AssetSourceIcon size={12} source={source} />}
            size="small"
            theme={tagTheme}
            variant="dark"
        >
            {assetSourceLabel(source)}
        </Tag>
    );
}

export function AssetSourceIcon({ size = 12, source }: AssetSourceIconProps) {
    const { Icon } = sourcePreset(source);

    return <Icon aria-hidden size={size} strokeWidth={2.2} />;
}

export function assetSourceTone(source?: string | null): string {
    return sourcePreset(source).tone;
}
