import { axiosInstance } from "@pudans-dev/api-client";

import { csrfHeaders } from "@/modules/_auth/composables/_auth-login";
import type { Activity, Template } from "@/modules/_workspace/_console/modules/dans/composables/_dans";

const API_ROOT = "/apis/api.pudans.tolim.cn/v1alpha1";

export type ActivityPage = {
    emptyState?: string | null;
    generatedAt?: string | null;
    items: Activity[];
    limit?: number;
    nextCursor?: string | null;
};

export type ActivityPageOptions = {
    cursor?: string | null;
    limit?: number;
};

export type TemplatePage = {
    emptyState?: string | null;
    generatedAt?: string | null;
    items: Template[];
    limit?: number;
    nextCursor?: string | null;
};

export type TemplatePageOptions = {
    category?: string | null;
    cursor?: string | null;
    limit?: number;
};

type ExploreCatalogItem = {
    key?: string;
    label?: string;
};

type ExploreCatalogResponse = {
    catalog?: {
        categories?: ExploreCatalogItem[];
    };
};

export type CreateCategoryOption = {
    key: string;
    label: string;
};

export type PublishTemplateInput = {
    categoryKey?: string;
    description?: string;
    generationTaskId: string;
    resultAssetId: string;
    tags?: string[];
    title: string;
    visibility: "private" | "public";
};

export type EditOwnedTemplateInput = {
    categoryKey?: string;
    coverAssetId?: string;
    description?: string;
    prompt?: string;
    settings?: Record<string, unknown>;
    tags?: string[];
    title?: string;
};

export async function listPublicCategories(): Promise<CreateCategoryOption[]> {
    const response = await axiosInstance.get<ExploreCatalogResponse>(`${API_ROOT}/catalogs/-/explore`);

    return (response.data.catalog?.categories ?? []).flatMap((item) =>
        item.key ? [{ key: item.key, label: item.label || item.key }] : [],
    );
}

export async function listPublicTemplates(options: TemplatePageOptions = {}): Promise<TemplatePage> {
    const response = await axiosInstance.get<TemplatePage>(`${API_ROOT}/templates/-/feed`, {
        params: {
            category: options.category ?? undefined,
            cursor: options.cursor ?? undefined,
            limit: options.limit ?? 100,
        },
    });

    return { ...response.data, items: response.data.items ?? [] };
}

export async function listMyTemplates(options: TemplatePageOptions = {}): Promise<TemplatePage> {
    const response = await axiosInstance.get<TemplatePage>(`${API_ROOT}/templates/-/mine`, {
        params: {
            cursor: options.cursor ?? undefined,
            limit: options.limit ?? 100,
        },
    });

    return { ...response.data, items: response.data.items ?? [] };
}

export async function publishTemplate(input: PublishTemplateInput): Promise<Template> {
    return (
        await axiosInstance.post<Template>(
            `${API_ROOT}/templates/-/publish`,
            {
                categoryKey: input.categoryKey,
                description: input.description,
                generationTaskId: input.generationTaskId,
                resultAssetId: input.resultAssetId,
                tags: input.tags,
                title: input.title,
                visibility: input.visibility,
            },
            { headers: csrfHeaders() },
        )
    ).data;
}

export async function submitOwnedTemplate(id: string): Promise<Template> {
    return (
        await axiosInstance.post<Template>(`${API_ROOT}/templates/${encodeURIComponent(id)}/submit`, undefined, {
            headers: csrfHeaders(),
        })
    ).data;
}

export async function archiveOwnedTemplate(id: string): Promise<Template> {
    return (
        await axiosInstance.post<Template>(`${API_ROOT}/templates/${encodeURIComponent(id)}/self-archive`, undefined, {
            headers: csrfHeaders(),
        })
    ).data;
}

export async function editOwnedTemplate(id: string, input: EditOwnedTemplateInput): Promise<Template> {
    return (
        await axiosInstance.post<Template>(`${API_ROOT}/templates/${encodeURIComponent(id)}/edit`, input, {
            headers: csrfHeaders(),
        })
    ).data;
}

export async function listPublicActivities(options: ActivityPageOptions = {}): Promise<ActivityPage> {
    const response = await axiosInstance.get<ActivityPage>(`${API_ROOT}/activities/-/feed`, {
        params: {
            cursor: options.cursor ?? undefined,
            limit: options.limit ?? 100,
        },
    });

    return { ...response.data, items: response.data.items ?? [] };
}
