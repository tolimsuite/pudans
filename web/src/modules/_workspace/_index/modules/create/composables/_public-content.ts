import { axiosInstance } from "@pudans-dev/api-client";

import { csrfHeaders } from "@/modules/_auth/composables/_auth-login";
import type { Activity, Template } from "@/modules/_workspace/_console/modules/dans/composables/_dans";

const API_ROOT = "/apis/api.pudans.tolim.cn/v1alpha1";

type FeedResponse<T> = {
    items?: T[];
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

export type CreateTemplateDraftInput = {
    categoryKey?: string;
    description?: string;
    generationTaskId: string;
    resultAssetId: string;
    tags?: string[];
    title: string;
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

export async function listPublicTemplates(limit = 100, category?: string | null): Promise<Template[]> {
    const response = await axiosInstance.get<FeedResponse<Template>>(`${API_ROOT}/templates/-/feed`, {
        params: { category: category ?? undefined, limit },
    });

    return response.data.items ?? [];
}

export async function listMyTemplates(limit = 100): Promise<Template[]> {
    const response = await axiosInstance.get<FeedResponse<Template>>(`${API_ROOT}/templates/-/mine`, {
        params: { limit },
    });

    return response.data.items ?? [];
}

export async function createTemplateDraft(input: CreateTemplateDraftInput): Promise<Template> {
    return (
        await axiosInstance.post<Template>(
            `${API_ROOT}/templates/-/draft`,
            {
                categoryKey: input.categoryKey,
                description: input.description,
                generationTaskId: input.generationTaskId,
                resultAssetId: input.resultAssetId,
                tags: input.tags,
                title: input.title,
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

export async function listPublicActivities(limit = 100): Promise<Activity[]> {
    const response = await axiosInstance.get<FeedResponse<Activity>>(`${API_ROOT}/activities/-/feed`, {
        params: { limit },
    });

    return response.data.items ?? [];
}
