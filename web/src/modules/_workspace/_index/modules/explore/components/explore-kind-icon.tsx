"use client";

import { BrowseGalleryIcon, ImageIcon, SoundIcon, VideoIcon } from "tdesign-icons-react";

type ExploreKindIconProps = {
    kind?: string | null;
    size?: number;
};

export function ExploreKindIcon({ kind, size = 18 }: ExploreKindIconProps) {
    if (kind === "video") {
        return <VideoIcon size={size} />;
    }
    if (kind === "audio") {
        return <SoundIcon size={size} />;
    }
    if (kind === "image") {
        return <ImageIcon size={size} />;
    }

    return <BrowseGalleryIcon size={size} />;
}
