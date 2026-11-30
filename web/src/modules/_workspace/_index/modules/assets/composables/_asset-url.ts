"use client";

import { useQuery } from "@tanstack/react-query";

import { getWorkspaceAssetDownloadUrl } from "@/modules/_workspace/_index/composables/_workspace-assets";

import { workspaceAssetDownloadUrlQueryKey } from "./_library-data";

const DOWNLOAD_URL_STALE_TIME = 4 * 60 * 1000;

export function useWorkspaceAssetUrl(storageFileId?: string) {
    return useQuery({
        enabled: Boolean(storageFileId),
        queryFn: () => {
            if (!storageFileId) {
                throw new Error("文件地址不可用。");
            }

            return getWorkspaceAssetDownloadUrl(storageFileId);
        },
        queryKey: workspaceAssetDownloadUrlQueryKey(storageFileId ?? "unavailable"),
        staleTime: DOWNLOAD_URL_STALE_TIME,
    });
}
