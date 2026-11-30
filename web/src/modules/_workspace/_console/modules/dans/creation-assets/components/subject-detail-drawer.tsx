"use client";

import { useState } from "react";

import Image from "next/image";

import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Drawer, Loading, Skeleton, Tag } from "tdesign-react";

import { useWorkspaceAssetUrl } from "@/modules/_workspace/_index/modules/assets/composables/_asset-url";
import {
    subjectKindLabel,
    subjectStatusLabel,
    subjectVisibilityLabel,
} from "@/modules/_workspace/_index/modules/assets/composables/_library-data";

import { CopyableIdentifier } from "../../../../components/copyable-identifier";
import { DescriptionGrid } from "../../../../components/description-grid";
import { EmptyValue } from "../../../../components/empty-value";
import { ObjectDetails } from "../../../../components/object-details";
import { consoleErrorMessage } from "../../../../composables/_errors";
import { formatDateTime } from "../../../../composables/_format";
import { type Subject, getAsset, getSubject } from "../../composables/_dans";
import type { AssetWithStorage } from "./asset-detail-drawer";

export type SubjectWithAvatar = Subject & {
    avatarAssetId?: string;
    metadata?: Record<string, unknown>;
    tags?: string[];
    updatedAt?: string;
};

type SubjectDetailDrawerProps = {
    onClose: () => void;
    subject: SubjectWithAvatar;
};

// 集中展示主体头像、归属和元数据。
export function SubjectDetailDrawer({ onClose, subject }: SubjectDetailDrawerProps) {
    const detailQuery = useQuery({
        queryFn: async () => (await getSubject(subject.id)) as SubjectWithAvatar,
        queryKey: ["dans", "creation", "subject-detail", subject.id],
    });
    const detail = detailQuery.data ?? subject;
    const avatarQuery = useQuery({
        enabled: Boolean(detail.avatarAssetId),
        queryFn: async () => (await getAsset(detail.avatarAssetId ?? "")) as AssetWithStorage,
        queryKey: ["dans", "creation", "asset-detail", detail.avatarAssetId ?? "unavailable"],
    });
    const avatarUrl = useWorkspaceAssetUrl(avatarQuery.data?.storageFileId);
    const [failedUrl, setFailedUrl] = useState<string>();
    const tags = detail.tags ?? [];
    const avatarSignedUrl = avatarUrl.data;
    const avatarFailed = Boolean(avatarSignedUrl) && failedUrl === avatarSignedUrl;

    return (
        <Drawer
            attach="body"
            closeBtn
            destroyOnClose
            footer={false}
            header="主体详情"
            onClose={onClose}
            size="min(760px, 100vw)"
            visible
        >
            <div className="flex min-w-0 flex-col gap-6">
                {detailQuery.error ? (
                    <Alert
                        message={`主体详情加载失败：${consoleErrorMessage(detailQuery.error)}`}
                        operation={
                            <Button onClick={() => void detailQuery.refetch()} size="small" variant="text">
                                重试
                            </Button>
                        }
                        theme="error"
                    />
                ) : null}
                {detailQuery.isPending ? <Skeleton animation="gradient" theme="paragraph" /> : null}

                <div className="flex min-w-0 items-center gap-4">
                    <div className="relative size-24 shrink-0 overflow-hidden rounded-2xl border border-[var(--td-component-stroke)] bg-[var(--td-bg-color-secondarycontainer)]">
                        {!detail.avatarAssetId ? (
                            <AvatarPlaceholder text="暂无头像" />
                        ) : avatarQuery.isPending ? (
                            <span className="flex size-full items-center justify-center">
                                <Loading loading size="20px" />
                            </span>
                        ) : avatarSignedUrl && !avatarFailed ? (
                            <Image
                                alt={detail.name || "主体头像"}
                                className="object-cover"
                                fill
                                onError={() => setFailedUrl(avatarSignedUrl)}
                                sizes="96px"
                                src={avatarSignedUrl}
                                unoptimized
                            />
                        ) : avatarQuery.error || avatarUrl.error || avatarFailed ? (
                            <AvatarPlaceholder text="头像无法加载" />
                        ) : (
                            <AvatarPlaceholder text="暂无头像文件" />
                        )}
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                        <span className="text-lg font-semibold break-words">{detail.name || "未命名主体"}</span>
                        <span className="text-sm text-[var(--td-text-color-secondary)]">
                            {subjectKindLabel(detail.kind)}
                        </span>
                        <div className="flex flex-wrap gap-1">
                            <Tag theme={detail.status === "active" ? "success" : "default"} variant="light">
                                {subjectStatusLabel(detail.status)}
                            </Tag>
                            <Tag variant="light">{subjectVisibilityLabel(detail.visibility)}</Tag>
                        </div>
                    </div>
                </div>

                {avatarQuery.error ? (
                    <Alert
                        message={`头像资产加载失败：${consoleErrorMessage(avatarQuery.error)}`}
                        operation={
                            <Button onClick={() => void avatarQuery.refetch()} size="small" variant="text">
                                重试
                            </Button>
                        }
                        theme="error"
                    />
                ) : null}
                {avatarUrl.error ? (
                    <Alert
                        message={`头像地址获取失败：${consoleErrorMessage(avatarUrl.error)}`}
                        operation={
                            <Button onClick={() => void avatarUrl.refetch()} size="small" variant="text">
                                重试
                            </Button>
                        }
                        theme="error"
                    />
                ) : null}
                {avatarFailed ? (
                    <Alert
                        message="头像图片无法加载。"
                        operation={
                            <Button
                                onClick={() => {
                                    setFailedUrl(undefined);
                                    void avatarUrl.refetch();
                                }}
                                size="small"
                                variant="text"
                            >
                                重试
                            </Button>
                        }
                        theme="error"
                    />
                ) : null}

                <section className="flex min-w-0 flex-col gap-2">
                    <SectionHeading title="描述" />
                    <p className="m-0 text-sm leading-6 break-words whitespace-pre-wrap">
                        {detail.description?.trim() || "未填写"}
                    </p>
                </section>

                <DescriptionGrid
                    columns={2}
                    items={[
                        { label: "主体标识", value: <CopyableIdentifier mask value={detail.id} /> },
                        { label: "类型", value: subjectKindLabel(detail.kind) },
                        { label: "状态", value: subjectStatusLabel(detail.status) },
                        { label: "可见性", value: subjectVisibilityLabel(detail.visibility) },
                        { label: "所属账号", value: detail.ownerId ?? <EmptyValue /> },
                        { label: "工作区", value: detail.workspaceId ?? <EmptyValue /> },
                        {
                            label: "头像资产",
                            value: <CopyableIdentifier mask value={detail.avatarAssetId} />,
                        },
                        { label: "创建时间", value: formatDateTime(detail.createdAt) },
                        { label: "更新时间", value: formatDateTime(detail.updatedAt) },
                    ]}
                />

                <section className="flex min-w-0 flex-col gap-2">
                    <SectionHeading aside={`共 ${tags.length} 个`} title="标签" />
                    {tags.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                            {tags.map((tag) => (
                                <Tag key={tag} size="small" variant="light">
                                    {tag}
                                </Tag>
                            ))}
                        </div>
                    ) : (
                        <EmptyValue />
                    )}
                </section>

                <section className="flex min-w-0 flex-col gap-2">
                    <SectionHeading title="元数据" />
                    <ObjectDetails emptyText="未填写" value={detail.metadata} />
                </section>
            </div>
        </Drawer>
    );
}

function AvatarPlaceholder({ text }: { text: string }) {
    return (
        <span className="flex size-full flex-col items-center justify-center gap-1 px-2 text-center text-xs text-[var(--td-text-color-placeholder)]">
            {text}
        </span>
    );
}

function SectionHeading({ aside, title }: { aside?: string; title: string }) {
    return (
        <div className="flex min-w-0 items-center justify-between gap-3">
            <span className="text-base font-semibold">{title}</span>
            {aside ? <span className="text-xs text-[var(--td-text-color-placeholder)]">{aside}</span> : null}
        </div>
    );
}
