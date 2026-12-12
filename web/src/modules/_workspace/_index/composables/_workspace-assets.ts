import { type Asset, axiosInstance } from "@pudans-dev/api-client";

import { csrfHeaders } from "@/modules/_auth/composables/_auth-login";
import {
    type StorageFile,
    abortStorageUpload,
    completeStorageUpload,
    createStorageFileDownloadUrl,
    initiateStorageUpload,
    presignStoragePart,
    uploadDirectStorageFile,
    uploadPresignedStoragePart,
    uploadStoragePart,
} from "@/modules/_workspace/_console/composables/_storage";

const API_ROOT = "/apis/api.pudans.tolim.cn/v1alpha1";

export type WorkspaceAssetKind = "audio" | "document" | "image" | "other" | "video";

export type WorkspaceAssetSource = "chat" | "creation" | "upload";

export type WorkspaceAsset = Asset & { id: string };

export type WorkspaceAssetPage = {
    emptyState?: string | null;
    generatedAt?: string | null;
    items: WorkspaceAsset[];
    limit?: number;
    nextCursor?: string | null;
};

type WorkspaceAssetFacet = {
    count: number;
    key: string;
};

export type WorkspaceAssetFacets = {
    emptyState?: string | null;
    generatedAt?: string | null;
    kinds: WorkspaceAssetFacet[];
    sources: WorkspaceAssetFacet[];
    total: number;
};

export type WorkspaceAssetListOptions = {
    cursor?: string | null;
    kind?: WorkspaceAssetKind;
    limit?: number;
    q?: string;
    source?: WorkspaceAssetSource;
};

export type WorkspaceAssetUploadOptions = {
    module: string;
    source: WorkspaceAssetSource;
};

// 列表过滤与分面统计共用同一口径，缺少 id 的脏数据直接丢弃。
export async function listWorkspaceAssets(options: WorkspaceAssetListOptions = {}): Promise<WorkspaceAssetPage> {
    const response = await axiosInstance.get<WorkspaceAssetPage>(`${API_ROOT}/assets/-/items`, {
        params: {
            cursor: options.cursor ?? undefined,
            kind: options.kind,
            limit: options.limit,
            q: options.q?.trim() || undefined,
            source: options.source,
        },
    });

    return {
        ...response.data,
        items: ensureWorkspaceAssets(response.data.items ?? []),
    };
}

// 分面统计一次返回类型、来源和总数，避免前端多次请求。
export async function getWorkspaceAssetFacets(): Promise<WorkspaceAssetFacets> {
    return (await axiosInstance.get<WorkspaceAssetFacets>(`${API_ROOT}/assets/-/facets`)).data;
}

export async function getWorkspaceAsset(id: string): Promise<WorkspaceAsset> {
    const response = await axiosInstance.get<Asset>(`${API_ROOT}/assets/${encodeURIComponent(id)}/view`);

    if (!response.data.id) {
        throw new Error("资产不存在。");
    }

    return response.data as WorkspaceAsset;
}

// 申请带时效的文件下载地址。
export async function getWorkspaceAssetDownloadUrl(storageFileId: string): Promise<string> {
    const url = await createStorageFileDownloadUrl(storageFileId);

    if (!url) {
        throw new Error("无法获取文件访问地址。");
    }

    return url;
}

const UPLOAD_CONCURRENCY = 3;

type WorkspaceAssetUploadFailure = {
    error: unknown;
    file: File;
};

class WorkspaceAssetUploadError extends Error {
    readonly assetIds: string[];
    readonly failures: WorkspaceAssetUploadFailure[];

    constructor(assetIds: string[], failures: WorkspaceAssetUploadFailure[]) {
        const details = failures
            .map(({ error, file }) => `${file.name}：${error instanceof Error ? error.message : String(error)}`)
            .join("；");
        super(`部分文件上传失败（已成功 ${assetIds.length} 个）：${details}`);
        this.name = "WorkspaceAssetUploadError";
        this.assetIds = assetIds;
        this.failures = failures;
    }
}

// 最多 3 个文件并发上传，返回顺序与输入顺序一致。
export async function uploadWorkspaceAssets(
    files: readonly File[],
    options: WorkspaceAssetUploadOptions,
): Promise<string[]> {
    if (files.length === 0) {
        return [];
    }

    const uploaded = new Array<string | undefined>(files.length);
    const failures: WorkspaceAssetUploadFailure[] = [];
    let nextIndex = 0;
    const workers = Array.from({ length: Math.min(UPLOAD_CONCURRENCY, files.length) }, async () => {
        while (true) {
            const index = nextIndex;
            nextIndex += 1;

            if (index >= files.length) {
                return;
            }

            const file = files[index];

            try {
                const storageFile = await uploadWorkspaceFile(file, options.module);
                uploaded[index] = await registerWorkspaceAsset(file, storageFile, options.source);
            } catch (error) {
                failures.push({ error, file });
            }
        }
    });

    await Promise.all(workers);
    const assetIds = uploaded.filter((assetId): assetId is string => Boolean(assetId));

    if (failures.length > 0) {
        throw new WorkspaceAssetUploadError(assetIds, failures);
    }

    return assetIds;
}

async function uploadWorkspaceFile(file: File, module: string): Promise<StorageFile> {
    if (file.size < 1) {
        throw new Error(`文件「${file.name}」是空文件。`);
    }

    const ticket = await initiateStorageUpload({
        contentType: file.type || undefined,
        module,
        originalName: file.name,
        policy: "",
        size: file.size,
    });

    try {
        if (ticket.directUpload) {
            await uploadDirectStorageFile(ticket.directUpload, file).promise;
            return await completeStorageUpload(ticket.fileId, ticket.uploadToken, []);
        }

        if (!ticket.uploadToken || ticket.partCount < 1 || (ticket.partCount > 1 && ticket.chunkSize <= 0)) {
            throw new Error("上传会话参数无效。");
        }

        for (let part = 1; part <= ticket.partCount; part += 1) {
            const chunkSize = ticket.chunkSize || file.size;
            const offset = (part - 1) * chunkSize;
            const body = file.slice(offset, offset + chunkSize);

            if (ticket.presigned) {
                const partUrl = await presignStoragePart(ticket.fileId, ticket.uploadToken, part);

                await uploadPresignedStoragePart(partUrl.url, body).promise;
            } else {
                await uploadStoragePart(ticket.fileId, ticket.uploadToken, part, body).promise;
            }
        }

        return await completeStorageUpload(ticket.fileId, ticket.uploadToken, []);
    } catch (error) {
        await abortStorageUpload(ticket.fileId, ticket.uploadToken).catch(() => undefined);
        throw error;
    }
}

// 资产登记依赖已完成的存储文件，缺少 id 视为登记失败。
async function registerWorkspaceAsset(
    file: File,
    storageFile: StorageFile,
    source: WorkspaceAssetSource,
): Promise<string> {
    const response = await axiosInstance.post<Asset>(
        `${API_ROOT}/assets/-/register`,
        {
            contentType: file.type || storageFile.spec.contentType,
            kind: assetKind(file),
            name: file.name,
            size: file.size,
            source,
            storageFileId: storageFile.metadata.name,
        },
        { headers: csrfHeaders() },
    );

    if (!response.data.id) {
        throw new Error(`文件「${file.name}」登记失败。`);
    }

    return response.data.id;
}

// 以 MIME 优先、扩展名兜底，未知类型归入 other。
function assetKind(file: File): WorkspaceAssetKind {
    if (file.type.startsWith("image/")) {
        return "image";
    }
    if (file.type.startsWith("video/")) {
        return "video";
    }
    if (file.type.startsWith("audio/")) {
        return "audio";
    }
    if (
        file.type.startsWith("text/") ||
        file.type === "application/pdf" ||
        file.name.endsWith(".doc") ||
        file.name.endsWith(".docx")
    ) {
        return "document";
    }

    return "other";
}

// 过滤没有 id 的占位资产，避免列表渲染出不可操作项。
function ensureWorkspaceAssets(items: Asset[]): WorkspaceAsset[] {
    return items.flatMap((asset) => (asset.id ? [asset as WorkspaceAsset] : []));
}
