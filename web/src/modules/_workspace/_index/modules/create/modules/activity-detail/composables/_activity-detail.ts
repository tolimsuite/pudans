import { axiosInstance } from "@pudans-dev/api-client";

import { csrfHeaders } from "@/modules/_auth/composables/_auth-login";
import { type WorkRecord } from "@/modules/_workspace/_index/composables/_work";

const API_ROOT = "/apis/api.pudans.tolim.cn/v1alpha1";
const ACTIVITY_WORK_PAGE_SIZE = 12;
const SUBMISSION_CANDIDATE_LIMIT = 100;

export type ActivityRecord = {
    id: string;
    ownerId?: string | null;
    workspaceId?: string | null;
    title?: string | null;
    description?: string | null;
    categoryKey?: string | null;
    rules?: string | null;
    coverAssetId?: string | null;
    templateId?: string | null;
    status?: string | null;
    visibility?: string | null;
    official?: boolean | null;
    startsAt?: string | null;
    endsAt?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
};

export type ActivityWorkPage = {
    items?: WorkRecord[];
    nextCursor?: string | null;
    limit?: number;
    emptyState?: string | null;
    generatedAt?: string | null;
};

export type ActivitySubmission = {
    id: string;
    activityId: string;
    workId: string;
    ownerId?: string | null;
    workspaceId?: string | null;
    status?: string | null;
    reviewNote?: string | null;
    submittedAt?: string | null;
    reviewedAt?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
};

export type ActivitySubmissionPage = {
    items?: ActivitySubmission[];
    nextCursor?: string | null;
    limit?: number;
    emptyState?: string | null;
};

const ACTIVITY_VISIBILITY_LABELS: Partial<Record<string, string>> = {
    private: "私密",
    public: "公开",
};

// 查询键带活动名称，切换活动时直接复用缓存而不串数据。
export function activityQueryKey(name: string) {
    return ["index", "activity", "view", name] as const;
}

export function activityWorksQueryKey(name: string) {
    return ["index", "activity", "works", name] as const;
}

export function activitySubmissionsQueryKey(name: string) {
    return ["index", "activity", "submissions", name] as const;
}

export function activityCandidateWorksQueryKey(creator: string) {
    return ["index", "activity", "candidate-works", creator] as const;
}

// 未知可见范围返回 undefined，由调用方决定是否隐藏该行。
export function activityVisibilityLabel(visibility?: string | null): string | undefined {
    return visibility ? ACTIVITY_VISIBILITY_LABELS[visibility] : undefined;
}

// 只有公开上架且有发布时间的作品才允许投稿，草稿和私有作品不可选。
export function isSubmissionEligible(work: WorkRecord): boolean {
    return Boolean(work.id && work.status === "published" && work.visibility === "public" && work.publishedAt);
}

// 标题为空时统一兜底，避免投稿列表出现空单元格。
export function activityWorkTitle(work?: WorkRecord | null): string {
    return work?.title?.trim() || "未命名作品";
}

export async function getActivityView(name: string): Promise<ActivityRecord> {
    const response = await axiosInstance.get<ActivityRecord>(`${API_ROOT}/activities/${encodeURIComponent(name)}/view`);

    return response.data;
}

export async function listActivityWorks(
    name: string,
    cursor: string | null,
    limit = ACTIVITY_WORK_PAGE_SIZE,
): Promise<ActivityWorkPage> {
    // 作品列表按游标分页，避免活动作品增长后出现深分页。
    const response = await axiosInstance.get<ActivityWorkPage>(
        `${API_ROOT}/activities/${encodeURIComponent(name)}/works`,
        { params: { cursor: cursor ?? undefined, limit } },
    );

    return response.data;
}

export async function listMyActivitySubmissions(name: string): Promise<ActivitySubmissionPage> {
    const response = await axiosInstance.get<ActivitySubmissionPage>(
        `${API_ROOT}/activities/${encodeURIComponent(name)}/submissions/-/mine`,
    );

    return response.data;
}

// 候选只取当前用户作品，上限 100 条避免弹窗一次拉全量。
export async function listSubmissionCandidates(creator: string): Promise<ActivityWorkPage> {
    const response = await axiosInstance.get<ActivityWorkPage>(`${API_ROOT}/works/-/all`, {
        params: { creator, limit: SUBMISSION_CANDIDATE_LIMIT },
    });

    return response.data;
}

// 重复投稿由后端幂等返回已有记录，前端不额外去重。
export async function submitActivityWork(name: string, workId: string): Promise<ActivitySubmission> {
    const response = await axiosInstance.post<ActivitySubmission>(
        `${API_ROOT}/activities/${encodeURIComponent(name)}/submissions`,
        { workId },
        { headers: csrfHeaders() },
    );

    return response.data;
}
