import { type Asset, axiosInstance } from "@pudans-dev/api-client";

import { isDemoMode } from "@/demo/_demo-mode";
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

// 演示模式由本地接口返回素材地址，真实模式申请带时效的下载地址。
export async function getWorkspaceAssetDownloadUrl(storageFileId: string): Promise<string> {
    const url = await createStorageFileDownloadUrl(storageFileId);

    if (!url) {
        throw new Error("无法获取文件访问地址。");
    }

    return url;
}

// 真实上传逐个文件走分片会话，Demo 模式只生成占位资产标识。
export async function uploadWorkspaceAssets(
    files: readonly File[],
    options: WorkspaceAssetUploadOptions,
): Promise<string[]> {
    if (isDemoMode()) {
        return files.map((file, index) => `demo-asset-${assetKind(file)}-${Date.now()}-${index}`);
    }

    const assetIds: string[] = [];

    for (const file of files) {
        const storageFile = await uploadWorkspaceFile(file, options.module);
        assetIds.push(await registerWorkspaceAsset(file, storageFile, options.source));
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
