"use client";

import { type ReactNode, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { DownloadIcon } from "tdesign-icons-react";
import { Alert, Button, Drawer, Empty, Skeleton, Tag, Tooltip } from "tdesign-react";

import { useCopyToClipboard } from "@/hooks/ui/use-copy-to-clipboard";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { useDownload } from "@/hooks/utils/use-download";
import { useWorkspaceAssetUrl } from "@/modules/_workspace/_index/modules/assets/composables/_asset-url";

import { CopyableIdentifier } from "../../../../components/copyable-identifier";
import { DescriptionGrid } from "../../../../components/description-grid";
import { EmptyValue } from "../../../../components/empty-value";
import { ObjectDetails } from "../../../../components/object-details";
import { consoleErrorMessage } from "../../../../composables/_errors";
import {
    formatBytes,
    formatCount,
    formatDateTime,
    formatElapsedTime,
    maskIdentifier,
} from "../../../../composables/_format";
import {
    type GenerationTask,
    type GenerationTaskArchivedFile,
    type GenerationTaskAttempt,
    getGenerationTaskResult,
    getGenerationTaskStatus,
} from "../../composables/_dans";
import {
    generationTaskAttemptStatusLabel,
    generationTaskAttemptStatusTheme,
    generationTaskErrorLabel,
    generationTaskMediaTypeLabel,
    generationTaskOperationLabel,
    generationTaskRegistrationStateLabel,
    generationTaskStatusLabel,
    generationTaskStatusTheme,
} from "../composables/_task-status";

type TaskDetailDrawerProps = {
    onClose: () => void;
    task: GenerationTask;
};

type DetailItem = {
    label: string;
    value?: ReactNode;
};

const ABNORMAL_STATUSES = new Set(["cancelled", "failed"]);

// 详情按业务模块分组，空值整行不渲染，避免满屏“未填写”。
export function TaskDetailDrawer({ onClose, task: taskProp }: TaskDetailDrawerProps) {
    const statusQuery = useQuery({
        queryFn: () => getGenerationTaskStatus(taskProp.id),
        queryKey: ["dans", "creation", "generation-task-status", taskProp.id],
    });
    const resultQuery = useQuery({
        queryFn: () => getGenerationTaskResult(taskProp.id),
        queryKey: ["dans", "creation", "generation-task-result", taskProp.id],
    });
    const task = statusQuery.data?.task ?? taskProp;
    const status = statusQuery.data;
    const attempts = status?.attempts ?? [];
    const result = resultQuery.data;
    const errorCode = task.errorCode?.trim();
    const errorMessage = task.errorMessage?.trim();
    const abnormal = ABNORMAL_STATUSES.has(task.status ?? "");

    return (
        <Drawer
            attach="body"
            closeBtn
            destroyOnClose
            footer={false}
            header="生成任务详情"
            onClose={onClose}
            size="min(760px, 100vw)"
            visible
        >
            <div className="flex min-w-0 flex-col gap-6">
                <DetailSection
                    items={[
                        { label: "任务标识", value: <CopyableTag value={task.id} /> },
                        { label: "状态", value: <TaskStatusTag status={task.status} /> },
                        {
                            label: "用户",
                            value: task.ownerId ? (
                                <NamedIdentifier name={task.ownerName} value={task.ownerId} />
                            ) : undefined,
                        },
                        {
                            label: "工作区",
                            value: task.workspaceId ? (
                                <NamedIdentifier name={task.workspaceName} value={task.workspaceId} />
                            ) : undefined,
                        },
                        dateItem("创建时间", task.createdAt),
                        dateItem("开始时间", task.startedAt),
                        dateItem("结束时间", task.finishedAt),
                        { label: "耗时", value: elapsedText(task) },
                        { label: "供应商请求", value: providerRequestText(task.providerRequestSent) },
                    ]}
                    title="基础信息"
                />

                <DetailSection
                    items={[
                        {
                            label: "媒体类型",
                            value: task.mediaType ? generationTaskMediaTypeLabel(task.mediaType) : undefined,
                        },
                        {
                            label: "生成方式",
                            value: task.operation
                                ? generationTaskOperationLabel(task.operation, task.mediaType)
                                : undefined,
                        },
                        {
                            label: "模型",
                            value: task.modelId ? (
                                <NamedIdentifier name={task.modelName} value={task.modelId} />
                            ) : undefined,
                        },
                    ]}
                    title="生成配置"
                />

                {task.prompt?.trim() ? (
                    <section className="flex min-w-0 flex-col gap-2">
                        <SectionHeading title="提示词" />
                        <pre className="m-0 max-h-[240px] overflow-auto rounded-lg border border-[var(--td-component-stroke)] bg-[var(--td-bg-color-secondarycontainer)] p-3 font-sans text-sm leading-6 break-words whitespace-pre-wrap">
                            {task.prompt}
                        </pre>
                    </section>
                ) : null}

                {statusQuery.isPending ? <Skeleton animation="gradient" theme="paragraph" /> : null}
                {status?.settings && Object.keys(status.settings).length > 0 ? (
                    <section className="flex min-w-0 flex-col gap-3">
                        <SectionHeading title="任务参数" />
                        <ObjectDetails value={status.settings} />
                    </section>
                ) : null}
                {status?.inputAssetIds?.length ? (
                    <section className="flex min-w-0 flex-col gap-3">
                        <SectionHeading title="输入资产" />
                        <IdentifierList ids={status.inputAssetIds} />
                    </section>
                ) : null}

                <DetailSection
                    items={[
                        {
                            label: "会话标识",
                            value: status?.sessionId ? <CopyableIdentifier mask value={status.sessionId} /> : undefined,
                        },
                        {
                            label: "运行标识",
                            value: status?.runId ? <CopyableIdentifier mask value={status.runId} /> : undefined,
                        },
                        {
                            label: "父任务",
                            value: status?.parentTaskId ? (
                                <NamedIdentifier name={status.parentTaskPrompt} value={status.parentTaskId} />
                            ) : undefined,
                        },
                        {
                            label: "父资产",
                            value: status?.parentAssetId ? (
                                <NamedIdentifier name={status.parentAssetName} value={status.parentAssetId} />
                            ) : undefined,
                        },
                    ]}
                    title="执行上下文"
                />

                <section className="flex min-w-0 flex-col gap-3">
                    <SectionHeading aside={`共 ${attempts.length} 次`} title="尝试记录" />
                    {statusQuery.isPending ? <Skeleton animation="gradient" theme="paragraph" /> : null}
                    {!statusQuery.isPending && !statusQuery.error && attempts.length === 0 ? (
                        <Empty description="暂无尝试记录" />
                    ) : null}
                    {attempts.length > 0 ? (
                        <div className="flex flex-col gap-3">
                            {attempts.map((attempt) => (
                                <AttemptCard attempt={attempt} key={attempt.id} modelName={task.modelName} />
                            ))}
                        </div>
                    ) : null}
                </section>

                {statusQuery.error ? (
                    <Alert
                        message={`生成状态加载失败：${consoleErrorMessage(statusQuery.error)}`}
                        operation={
                            <Button onClick={() => void statusQuery.refetch()} size="small" variant="text">
                                重试
                            </Button>
                        }
                        theme="error"
                    />
                ) : null}

                <section className="flex min-w-0 flex-col gap-3">
                    <SectionHeading title="执行结果" />
                    {abnormal && (errorCode || errorMessage) ? (
                        <Alert
                            maxLine={6}
                            message={errorMessage || "供应商未返回错误详情。"}
                            theme="error"
                            title={errorCode ? `${generationTaskErrorLabel(errorCode)}（${errorCode}）` : "生成失败"}
                        />
                    ) : null}
                    {resultQuery.error ? (
                        <Alert
                            message={`生成结果加载失败：${consoleErrorMessage(resultQuery.error)}`}
                            operation={
                                <Button onClick={() => void resultQuery.refetch()} size="small" variant="text">
                                    重试
                                </Button>
                            }
                            theme="error"
                        />
                    ) : null}
                    {resultQuery.isPending ? <Skeleton animation="gradient" theme="paragraph" /> : null}
                    {result ? (
                        <>
                            <DescriptionGrid
                                columns={2}
                                items={visibleItems([
                                    {
                                        label: "结果状态",
                                        value: result.status ? <TaskStatusTag status={result.status} /> : undefined,
                                    },
                                    {
                                        label: "归档注册状态",
                                        value: result.registrationState
                                            ? generationTaskRegistrationStateLabel(result.registrationState)
                                            : undefined,
                                    },
                                    {
                                        label: "结果资产",
                                        value: `${formatCount(result.resultAssetIds?.length ?? 0)} 个`,
                                    },
                                    dateItem("完成时间", result.finishedAt),
                                ])}
                            />
                            {result.message?.trim() ? (
                                <span className="text-sm break-words whitespace-pre-wrap">{result.message}</span>
                            ) : null}
                            <IdentifierList ids={result.resultAssetIds} />
                            {result.storageFiles?.length ? (
                                <div className="flex min-w-0 flex-col gap-3">
                                    {result.storageFiles.map((file, index) => (
                                        <ArchivedFileCard
                                            file={file}
                                            key={file.fileId ?? `${file.originalName ?? "file"}-${index}`}
                                        />
                                    ))}
                                </div>
                            ) : (
                                <EmptyValue text="暂无归档文件" />
                            )}
                        </>
                    ) : null}
                </section>
            </div>
        </Drawer>
    );
}

// 值缺失的字段整行丢弃，只有真实数据才占位。
function visibleItems(items: DetailItem[]): Array<{ label: string; value: ReactNode }> {
    return items.filter(
        (item): item is { label: string; value: ReactNode } =>
            item.value !== undefined && item.value !== null && item.value !== "",
    );
}

function DetailSection({ columns = 2, items, title }: { columns?: 2 | 3 | 4; items: DetailItem[]; title: string }) {
    const visible = visibleItems(items);

    if (visible.length === 0) {
        return null;
    }

    return (
        <section className="flex min-w-0 flex-col gap-3">
            <SectionHeading title={title} />
            <DescriptionGrid columns={columns} items={visible} />
        </section>
    );
}

// 展示业务名称，UUID 只在悬浮提示里出现，排查时仍可复制。
function NamedIdentifier({ name, value }: { name?: string; value: string }) {
    return (
        <span className="inline-flex min-w-0 items-center gap-1">
            <span className="truncate">{name?.trim() || "名称不可用"}</span>
            <Tooltip content={value} placement="top">
                <span className="font-mono text-[11px] text-[var(--td-text-color-placeholder)]">
                    {maskIdentifier(value)}
                </span>
            </Tooltip>
        </span>
    );
}

function CopyableTag({ value }: { value: string }) {
    const prompt = useMessagePrompt();
    const { copy } = useCopyToClipboard();

    return (
        <Tag
            className="cursor-pointer font-mono text-xs"
            onClick={() => {
                void copy(value).then((copied) => {
                    if (copied) {
                        prompt.success("已复制任务标识");
                        return;
                    }
                    prompt.error("复制失败，请手动选择任务标识后复制。");
                });
            }}
            variant="outline"
        >
            {value}
        </Tag>
    );
}

function dateItem(label: string, value?: string): DetailItem {
    return { label, value: value ? formatDateTime(value) : undefined };
}

function elapsedText(task: GenerationTask): string | undefined {
    if (!task.startedAt || !task.finishedAt) {
        return undefined;
    }
    const duration = new Date(task.finishedAt).getTime() - new Date(task.startedAt).getTime();

    return Number.isFinite(duration) && duration > 0 ? formatElapsedTime(duration) : undefined;
}

function providerRequestText(sent?: boolean): string | undefined {
    if (sent === undefined) {
        return undefined;
    }

    return sent ? "已发送" : "未发送";
}

function AttemptCard({ attempt, modelName }: { attempt: GenerationTaskAttempt; modelName?: string }) {
    return (
        <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-[var(--td-component-stroke)] p-3">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">第 {attempt.attemptNo ?? "未知"} 次尝试</span>
                    <Tag theme={generationTaskAttemptStatusTheme(attempt.status)} variant="light">
                        {generationTaskAttemptStatusLabel(attempt.status)}
                    </Tag>
                </div>
                <span className="font-mono text-xs text-[var(--td-text-color-placeholder)]">{attempt.id}</span>
            </div>
            <DescriptionGrid
                columns={2}
                items={visibleItems([
                    { label: "渠道", value: <CopyableIdentifier mask value={attempt.channelId} /> },
                    {
                        label: "模型",
                        value: attempt.modelId ? (
                            <NamedIdentifier name={modelName} value={attempt.modelId} />
                        ) : undefined,
                    },
                    {
                        label: "供应商任务编号",
                        value: <CopyableIdentifier mask value={attempt.providerTaskId} />,
                    },
                    {
                        label: "供应商请求编号",
                        value: <CopyableIdentifier mask value={attempt.providerRequestId} />,
                    },
                    dateItem("开始时间", attempt.startedAt),
                    dateItem("结束时间", attempt.finishedAt),
                ])}
            />
            {attempt.errorCode || attempt.errorMessage ? (
                <Alert
                    maxLine={6}
                    message={attempt.errorMessage?.trim() || "供应商未返回错误详情。"}
                    theme="error"
                    title={
                        attempt.errorCode
                            ? `${generationTaskErrorLabel(attempt.errorCode)}（${attempt.errorCode}）`
                            : "尝试失败"
                    }
                />
            ) : null}
        </div>
    );
}

function ArchivedFileCard({ file }: { file: GenerationTaskArchivedFile }) {
    const urlQuery = useWorkspaceAssetUrl(file.fileId);
    const { download } = useDownload();
    const prompt = useMessagePrompt();
    const [downloading, setDownloading] = useState(false);

    // 内容接口按附件返回，直接导航会被浏览器当下载拦截，这里取回字节自行保存。
    const saveFile = async () => {
        if (!urlQuery.data) {
            return;
        }

        setDownloading(true);
        try {
            const response = await fetch(urlQuery.data);

            if (!response.ok) {
                throw new Error(`下载失败（HTTP ${response.status}）。`);
            }
            download(await response.blob(), file.originalName || file.fileId || "download");
        } catch (error) {
            prompt.error(`文件下载失败：${consoleErrorMessage(error)}`);
        } finally {
            setDownloading(false);
        }
    };

    return (
        <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-[var(--td-component-stroke)] p-3">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-medium">{file.originalName || "未命名文件"}</span>
                <Tag variant="light">{file.mediaType ? generationTaskMediaTypeLabel(file.mediaType) : "未知媒体"}</Tag>
            </div>
            <DescriptionGrid
                columns={2}
                items={visibleItems([
                    { label: "文件标识", value: <CopyableIdentifier mask value={file.fileId} /> },
                    { label: "内容类型", value: file.contentType },
                    { label: "大小", value: file.size === undefined ? undefined : formatBytes(file.size) },
                    {
                        label: "结果文件",
                        value: urlQuery.data ? (
                            <Button
                                icon={<DownloadIcon />}
                                loading={downloading}
                                onClick={() => void saveFile()}
                                size="small"
                                theme="primary"
                                variant="outline"
                            >
                                下载文件
                            </Button>
                        ) : undefined,
                    },
                ])}
            />
        </div>
    );
}

function TaskStatusTag({ status }: { status?: string }) {
    return (
        <Tag theme={generationTaskStatusTheme(status)} variant="light">
            {generationTaskStatusLabel(status)}
        </Tag>
    );
}

function IdentifierList({ ids }: { ids?: string[] }) {
    if (!ids?.length) {
        return null;
    }

    return (
        <div className="flex flex-col gap-1">
            {ids.map((id) => (
                <CopyableIdentifier key={id} mask value={id} />
            ))}
        </div>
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
