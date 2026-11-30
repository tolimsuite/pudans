"use client";

import { type ReactNode, useState } from "react";

import Image from "next/image";

import { useQuery } from "@tanstack/react-query";

import { conversationAssetQueryKey, getConversationAsset } from "@/modules/_workspace/_index/composables/_conversation";
import { useWorkspaceAssetUrl } from "@/modules/_workspace/_index/modules/assets/composables/_asset-url";

type AssetCoverImageProps = {
    assetId?: string | null;
    alt?: string;
    className: string;
    fallback: ReactNode;
    previewUrl?: string | null;
    priority?: boolean;
    sizes: string;
};

// 素材预览地址优先，其次读元数据，最后才请求签名下载地址
export function AssetCoverImage({
    assetId,
    alt = "",
    className,
    fallback,
    previewUrl,
    priority = false,
    sizes,
}: AssetCoverImageProps) {
    const assetQuery = useQuery({
        enabled: Boolean(assetId) && !previewUrl,
        queryFn: () => getConversationAsset(assetId ?? ""),
        queryKey: conversationAssetQueryKey(assetId ?? "unavailable"),
        retry: false,
        staleTime: Infinity,
    });
    const asset = assetQuery.data?.asset;
    const metadataPreviewUrl: unknown = asset?.metadata?.previewUrl;
    const embeddedPreviewUrl = typeof metadataPreviewUrl === "string" ? metadataPreviewUrl.trim() : "";
    const isImage = asset?.kind === "image" || Boolean(asset?.contentType?.startsWith("image/"));
    const urlQuery = useWorkspaceAssetUrl(embeddedPreviewUrl ? undefined : isImage ? asset?.storageFileId : undefined);
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const explicitPreviewUrl = previewUrl?.trim();
    const resolvedUrl = explicitPreviewUrl || embeddedPreviewUrl || urlQuery.data?.trim() || undefined;
    const imageFailed = Boolean(resolvedUrl) && failedUrl === resolvedUrl;

    if (!resolvedUrl || imageFailed) {
        return fallback;
    }

    return (
        <Image
            alt={alt}
            className={className}
            fill
            onError={() => setFailedUrl(resolvedUrl)}
            priority={priority}
            sizes={sizes}
            src={resolvedUrl}
            unoptimized
        />
    );
}
