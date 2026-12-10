"use client";

import { useState } from "react";

import { DeleteIcon, HelpCircleIcon, LockOnIcon } from "tdesign-icons-react";
import { Button, Input, Select, Switch, Tag, Tooltip } from "tdesign-react";

import { confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";

import { ProviderMark } from "../../components/provider-mark";
import type { AiChannel, AiChannelTestResult, AiProviderDescriptor } from "../../composables/_dans";
import { ProviderSecretInput } from "./provider-secret-input";

export type ProviderDraft = {
    apiKey?: string;
    baseUrl: string;
    enabled: boolean;
};

type ModelOption = {
    label: string;
    value: string;
};

type ProviderDetailProps = {
    builtIn: boolean;
    channel?: AiChannel;
    descriptor: AiProviderDescriptor;
    modelOptions: ModelOption[];
    onDelete: () => Promise<void>;
    onPersist: (draft: ProviderDraft) => Promise<AiChannel>;
    onTest: (channel: AiChannel, model?: string) => Promise<AiChannelTestResult>;
    routeCount: number;
};

function isEnabled(channel?: AiChannel): boolean {
    return channel?.status === "active";
}

export function ProviderDetail({
    builtIn,
    channel,
    descriptor,
    modelOptions,
    onDelete,
    onPersist,
    onTest,
    routeCount,
}: ProviderDetailProps) {
    const prompt = useMessagePrompt();
    const [apiKey, setApiKey] = useState("");
    const [baseUrl, setBaseUrl] = useState(channel?.baseUrl ?? descriptor.defaultBaseUrl ?? "");
    const [enabled, setEnabled] = useState(channel ? isEnabled(channel) : false);
    const [pending, setPending] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [testing, setTesting] = useState(false);
    const [testModel, setTestModel] = useState<string>();
    const [testResult, setTestResult] = useState<AiChannelTestResult>();
    const [savedAt, setSavedAt] = useState<string>();

    const persist = async (nextEnabled = enabled): Promise<AiChannel> => {
        const resolvedBaseUrl = baseUrl.trim();
        if (!resolvedBaseUrl) {
            throw new Error("请输入 API 代理地址。");
        }
        if (!channel && !apiKey.trim()) {
            throw new Error(`当前工作区尚未配置 ${descriptor.displayName} API Key。`);
        }

        setPending(true);
        try {
            const saved = await onPersist({
                apiKey: apiKey.trim() || undefined,
                baseUrl: resolvedBaseUrl,
                enabled: nextEnabled,
            });
            setApiKey("");
            setEnabled(isEnabled(saved));
            setSavedAt(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
            return saved;
        } finally {
            setPending(false);
        }
    };

    const saveSilently = async (nextEnabled = enabled) => {
        try {
            await persist(nextEnabled);
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "渠道配置保存失败。") });
        }
    };

    const toggleEnabled = async (value: boolean | string) => {
        if (typeof value !== "boolean" || value === enabled) {
            return;
        }
        if (value && !channel && !apiKey.trim()) {
            prompt.warning({ content: `请先填写 ${descriptor.displayName} API Key，再启用服务商。` });
            return;
        }

        setEnabled(value);
        try {
            await persist(value);
        } catch (error) {
            setEnabled(!value);
            prompt.error({ content: consoleErrorMessage(error, "渠道状态更新失败。") });
        }
    };

    const test = async () => {
        if (!channel && !apiKey.trim()) {
            prompt.warning({
                content: `当前工作区没有 ${descriptor.displayName} 渠道凭据；若密钥配置在其他工作区，请在对应工作区检查。`,
            });
            return;
        }
        setTesting(true);
        try {
            const saved = await persist();
            const result = await onTest(saved, testModel);
            setTestResult(result);
            if (result.success) {
                prompt.success({ content: "渠道连通性检查通过。" });
            } else {
                prompt.error({ content: testFailureMessage(result) });
            }
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "渠道连通性检查失败。") });
        } finally {
            setTesting(false);
        }
    };

    const remove = async () => {
        setDeleting(true);
        try {
            await onDelete();
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "服务商配置删除失败。") });
        } finally {
            setDeleting(false);
        }
    };

    const confirmDelete = () => {
        if (!channel || deleting) {
            return;
        }

        confirmGlobalDialog({
            cancelText: "取消",
            confirmText: "删除服务商",
            content: (
                <div className="grid gap-2">
                    <p className="m-0">
                        将删除当前工作区的「{descriptor.displayName}」渠道配置
                        {routeCount > 0 ? `，并移除 ${routeCount} 条模型路由` : ""}。
                    </p>
                    <p className="m-0 text-xs text-[var(--td-text-color-secondary)]">
                        {builtIn
                            ? "内置服务商目录不会删除，删除后仍会以未配置状态出现在服务商列表中。"
                            : "删除后该服务商会从当前工作区的服务商列表移除。"}
                    </p>
                    <p className="m-0 text-xs text-[var(--td-text-color-secondary)]">
                        模型广场会同步移除这些路由对应的模型选项；如果服务商已有历史调用记录，服务端可能拒绝删除渠道配置。
                    </p>
                </div>
            ),
            danger: true,
            onConfirm: () => void remove(),
            title: "删除服务商配置",
        });
    };

    return (
        <section className="flex min-w-0 flex-col gap-6 p-4 lg:p-6">
            <header className="flex flex-wrap items-center gap-3">
                <ProviderMark logoUrl={descriptor.logoUrl} provider={descriptor.provider} size="large" />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <h2 className="m-0 truncate text-xl font-semibold">{descriptor.displayName}</h2>
                        {descriptor.documentationUrl ? (
                            <Tooltip content="打开服务商文档">
                                <a
                                    aria-label={`${descriptor.displayName} 文档`}
                                    className="inline-flex text-[var(--td-text-color-placeholder)] transition-colors hover:text-[var(--td-brand-color)]"
                                    href={descriptor.documentationUrl}
                                    rel="noreferrer"
                                    target="_blank"
                                >
                                    <HelpCircleIcon size="18px" />
                                </a>
                            </Tooltip>
                        ) : null}
                    </div>
                    {descriptor.description ? (
                        <p className="m-0 mt-1 line-clamp-1 text-xs text-[var(--td-text-color-placeholder)]">
                            {descriptor.description}
                        </p>
                    ) : null}
                </div>
                {savedAt ? (
                    <span className="text-xs text-[var(--td-text-color-placeholder)]">已保存 {savedAt}</span>
                ) : null}
                {channel ? (
                    <Button
                        aria-label="删除服务商"
                        disabled={pending || testing || deleting}
                        icon={<DeleteIcon />}
                        loading={deleting}
                        onClick={confirmDelete}
                        theme="danger"
                        variant="outline"
                    >
                        删除服务商
                    </Button>
                ) : null}
                <Switch
                    aria-label="启用渠道"
                    loading={pending}
                    onChange={(value) => void toggleEnabled(value)}
                    value={enabled}
                />
            </header>

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(220px,320px)_minmax(0,1fr)]">
                <div>
                    <div className="text-sm font-medium">API Key</div>
                    <p className="m-0 mt-1 text-xs leading-5 text-[var(--td-text-color-placeholder)]">
                        请填写你的 {descriptor.displayName} API Key
                        {channel?.credentialConfigured ? "；留空会保留已保存的凭据。" : "。"}
                    </p>
                </div>
                <ProviderSecretInput
                    onBlur={() => {
                        if (channel && apiKey.trim()) {
                            void saveSilently();
                        }
                    }}
                    onChange={setApiKey}
                    placeholder={
                        channel?.credentialConfigured ? "已配置，输入新值以替换" : `${descriptor.displayName} API Key`
                    }
                    value={apiKey}
                />

                <div>
                    <div className="text-sm font-medium">API 代理地址</div>
                    <p className="m-0 mt-1 text-xs leading-5 text-[var(--td-text-color-placeholder)]">
                        必须包含 http(s)://
                    </p>
                </div>
                <Input
                    onBlur={() => {
                        if (channel && baseUrl.trim() && baseUrl.trim() !== (channel.baseUrl ?? "")) {
                            void saveSilently();
                        }
                    }}
                    onChange={setBaseUrl}
                    placeholder={descriptor.defaultBaseUrl ?? "https://api.example.com"}
                    value={baseUrl}
                />

                <div>
                    <div className="text-sm font-medium">连通性检查</div>
                    <p className="m-0 mt-1 text-xs leading-5 text-[var(--td-text-color-placeholder)]">
                        测试 API Key 与代理地址是否正确填写
                    </p>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Select
                        className="min-w-0 flex-1"
                        clearable
                        onChange={(value) => setTestModel(value ? String(value) : undefined)}
                        options={modelOptions}
                        placeholder="自动检查模型目录"
                        value={testModel}
                        valueType="value"
                    />
                    <Button loading={testing || pending} onClick={() => void test()} variant="outline">
                        检查
                    </Button>
                    {testResult ? (
                        <Tag theme={testResult.success ? "success" : "danger"} variant="light">
                            {testResult.success ? "可用" : "失败"}
                        </Tag>
                    ) : null}
                </div>
            </div>

            <div className="flex items-start justify-end gap-2 text-xs text-[var(--td-text-color-placeholder)]">
                <LockOnIcon className="mt-0.5 shrink-0" />
                <span>你的密钥与代理地址将使用 AES-GCM 加密算法进行加密</span>
            </div>
        </section>
    );
}

// 失败提示补充上游状态码，鉴权类错误直接给出排查方向。
function testFailureMessage(result: AiChannelTestResult): string {
    const base = result.message ?? "渠道连通性检查失败。";

    if (result.statusCode == null) {
        return base;
    }
    if (result.statusCode === 401 || result.statusCode === 403) {
        return `${base}（HTTP ${result.statusCode}，请确认 API Key 有效且账号已开通该服务）`;
    }

    return `${base}（HTTP ${result.statusCode}）`;
}
