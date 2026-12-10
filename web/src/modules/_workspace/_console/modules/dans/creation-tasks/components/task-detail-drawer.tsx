"use client";

import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Drawer, Empty, Skeleton, Tag, Tooltip } from "tdesign-react";

import { CopyableIdentifier } from "../../../../components/copyable-identifier";
import { DescriptionGrid } from "../../../../components/description-grid";
import { EmptyValue } from "../../../../components/empty-value";
import { ObjectDetails } from "../../../../components/object-details";
import { consoleErrorMessage } from "../../../../composables/_errors";
import { formatBytes, formatCount, formatDateTime } from "../../../../composables/_format";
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
    generationTaskRegistrationStateLabel,
    generationTaskStatusLabel,
    generationTaskStatusTheme,
} from "../composables/_task-status";

type TaskDetailDrawerProps = {
    onClose: () => void;
    task: GenerationTask;
};

// 便于运营核对完整生成链路和失败原因。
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
    const attempts = statusQuery.data?.attempts ?? [];
    const result = resultQuery.data;
    const descriptionItems = [
        { label: "任务标识", value: <CopyableIdentifier mask value={task.id} /> },
        { label: "状态", value: <TaskStatusTag status={task.status} /> },
        { label: "用户名称", value: task.ownerName?.trim() || <EmptyValue /> },
        { label: "用户标识", value: task.ownerId ?? <EmptyValue /> },
        { label: "媒体类型", value: task.mediaType ?? <EmptyValue /> },
        { label: "操作", value: task.operation ?? <EmptyValue /> },
        { label: "模型名称", value: task.modelName?.trim() || <EmptyValue /> },
        { label: "模型标识", value: task.modelId ?? <EmptyValue /> },
        {
            label: "供应商请求",
            value:
                task.providerRequestSent === undefined ? (
                    <EmptyValue />
                ) : task.providerRequestSent ? (
                    "已发送"
                ) : (
                    "未发送"
                ),
        },
        { label: "结果资产", value: `${formatCount(task.resultAssetIds?.length ?? 0)} 个` },
        { label: "创建时间", value: formatDateTime(task.createdAt) },
        { label: "开始时间", value: formatDateTime(task.startedAt) },
        { label: "结束时间", value: formatDateTime(task.finishedAt) },
        {
            label: "错误代码",
            value: task.errorCode ? (
                <Tooltip content={task.errorCode} placement="top-left">
                    <span>{generationTaskErrorLabel(task.errorCode)}</span>
                </Tooltip>
            ) : (
                <EmptyValue />
            ),
        },
        { label: "错误信息", value: task.errorMessage?.trim() || <EmptyValue /> },
    ];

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
                <DescriptionGrid columns={2} items={descriptionItems} />

                <section className="flex min-w-0 flex-col gap-2">
                    <SectionHeading title="提示词" />
                    <pre className="m-0 max-h-[240px] overflow-auto rounded-lg border border-[var(--td-component-stroke)] bg-[var(--td-bg-color-secondarycontainer)] p-3 font-sans text-sm leading-6 break-words whitespace-pre-wrap">
                        {task.prompt?.trim() || "未填写"}
                    </pre>
                </section>

                <section className="flex min-w-0 flex-col gap-3">
                    <SectionHeading title="执行上下文" />
                    {statusQuery.isPending ? <Skeleton animation="gradient" theme="paragraph" /> : null}
                    {statusQuery.data ? (
                        <DescriptionGrid
                            columns={2}
                            items={[
                                {
                                    label: "会话标识",
                                    value: <CopyableIdentifier mask value={statusQuery.data.sessionId} />,
                                },
                                {
                                    label: "运行标识",
                                    value: <CopyableIdentifier mask value={statusQuery.data.runId} />,
                                },
                                {
                                    label: "父任务",
                                    value: <CopyableIdentifier mask value={statusQuery.data.parentTaskId} />,
                                },
                                {
                                    label: "父资产",
                                    value: <CopyableIdentifier mask value={statusQuery.data.parentAssetId} />,
                                },
                            ]}
                        />
                    ) : null}
                </section>

                <section className="flex min-w-0 flex-col gap-3">
                    <SectionHeading title="输入资产" />
                    {statusQuery.isPending ? (
                        <Skeleton animation="gradient" theme="paragraph" />
                    ) : (
                        <IdentifierList ids={statusQuery.data?.inputAssetIds} />
                    )}
                </section>

                <section className="flex min-w-0 flex-col gap-3">
                    <SectionHeading title="任务参数" />
                    {statusQuery.isPending ? (
                        <Skeleton animation="gradient" theme="paragraph" />
                    ) : (
                        <ObjectDetails emptyText="未填写" value={statusQuery.data?.settings} />
                    )}
                </section>

                <section className="flex min-w-0 flex-col gap-3">
                    <SectionHeading aside={`共 ${attempts.length} 次`} title="尝试记录" />
                    {statusQuery.isPending ? <Skeleton animation="gradient" theme="paragraph" /> : null}
                    {!statusQuery.isPending && !statusQuery.error && attempts.length === 0 ? (
                        <Empty description="暂无尝试记录" />
                    ) : null}
                    {attempts.length > 0 ? (
                        <div className="flex flex-col gap-3">
                            {attempts.map((attempt) => (
                                <AttemptCard attempt={attempt} key={attempt.id} />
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
                    <SectionHeading title="结果明细" />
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
                                items={[
                                    {
                                        label: "结果状态",
                                        value: result.status ? (
                                            <TaskStatusTag status={result.status} />
                                        ) : (
                                            <EmptyValue />
                                        ),
                                    },
                                    {
                                        label: "结果任务",
                                        value: <CopyableIdentifier mask value={result.taskId} />,
                                    },
                                    {
                                        label: "归档注册状态",
                                        value: result.registrationState ? (
                                            generationTaskRegistrationStateLabel(result.registrationState)
                                        ) : (
                                            <EmptyValue />
                                        ),
                                    },
                                    {
                                        label: "结果资产",
                                        value: `${formatCount(result.resultAssetIds?.length ?? 0)} 个`,
                                    },
                                    { label: "完成时间", value: formatDateTime(result.finishedAt) },
                                ]}
                            />
                            <div className="flex min-w-0 flex-col gap-1">
                                <span className="text-xs text-[var(--td-text-color-placeholder)]">结果消息</span>
                                <span className="text-sm break-words whitespace-pre-wrap">
                                    {result.message?.trim() || "未填写"}
                                </span>
                            </div>
                            <IdentifierList ids={result.resultAssetIds} />
                            <div className="flex min-w-0 flex-col gap-2">
                                <span className="text-sm font-medium">归档文件</span>
                                {result.storageFiles?.length ? (
                                    <div className="flex flex-col gap-3">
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
                            </div>
                        </>
                    ) : null}
                </section>
            </div>
        </Drawer>
    );
}

function AttemptCard({ attempt }: { attempt: GenerationTaskAttempt }) {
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
                items={[
                    { label: "渠道", value: <CopyableIdentifier mask value={attempt.channelId} /> },
                    { label: "模型标识", value: attempt.modelId ?? <EmptyValue /> },
                    { label: "供应商任务编号", value: <CopyableIdentifier mask value={attempt.providerTaskId} /> },
                    {
                        label: "供应商请求编号",
                        value: <CopyableIdentifier mask value={attempt.providerRequestId} />,
                    },
                    { label: "开始时间", value: formatDateTime(attempt.startedAt) },
                    { label: "结束时间", value: formatDateTime(attempt.finishedAt) },
                ]}
            />
            {attempt.errorCode || attempt.errorMessage ? (
                <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-[var(--td-bg-color-error-container)] p-3">
                    {attempt.errorCode ? (
                        <Tooltip content={attempt.errorCode} placement="top-left">
                            <span className="text-xs">{generationTaskErrorLabel(attempt.errorCode)}</span>
                        </Tooltip>
                    ) : null}
                    <span className="text-sm break-words whitespace-pre-wrap">
                        {attempt.errorMessage?.trim() || "供应商未返回错误详情。"}
                    </span>
                </div>
            ) : null}
        </div>
    );
}

function ArchivedFileCard({ file }: { file: GenerationTaskArchivedFile }) {
    return (
        <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-[var(--td-component-stroke)] p-3">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-medium">{file.originalName || "未命名文件"}</span>
                <Tag variant="light">{file.mediaType ?? "未知媒体"}</Tag>
            </div>
            <DescriptionGrid
                columns={2}
                items={[
                    { label: "文件标识", value: <CopyableIdentifier mask value={file.fileId} /> },
                    { label: "内容类型", value: file.contentType ?? <EmptyValue /> },
                    { label: "大小", value: formatBytes(file.size) },
                ]}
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
        return <EmptyValue />;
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
