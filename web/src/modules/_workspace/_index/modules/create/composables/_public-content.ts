import { axiosInstance } from "@pudans-dev/api-client";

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

export async function listPublicActivities(limit = 100): Promise<Activity[]> {
    const response = await axiosInstance.get<FeedResponse<Activity>>(`${API_ROOT}/activities/-/feed`, {
        params: { limit },
    });

    return response.data.items ?? [];
}
