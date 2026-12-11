"use client";

import { type ReactNode, useMemo, useState } from "react";

import { Button, Form, Input, InputNumber, Select, Slider, Switch, Tag } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatDateTime } from "@/modules/_workspace/_console/composables/_format";
import { IdentityDialogFooter } from "@/modules/_workspace/_console/modules/identity/components/identity-dialog-footer";

import { DescriptionGrid } from "../../../../components/description-grid";
import {
    type AiChannelModel,
    type AiModel,
    type AiProviderDescriptor,
    type AiProviderModelDescriptor,
    createAiChannelModel,
    createAiModel,
    deleteAiModel,
    updateAiChannelModel,
    updateAiModel,
} from "../../composables/_dans";
import {
    MODEL_FEATURE_LABELS,
    MODEL_TYPE_LABELS,
    MODEL_TYPE_OPTIONS,
    type ModelParameterDefinition,
    formatTokenLimit,
    mediaTypeLabel,
    modalityLabel,
    modelCatalogCreated,
    modelCatalogStatus,
    modelDescription,
    modelFeatures,
    modelModalities,
    modelParameterGroups,
    modelParameters,
    modelProtocols,
    modelSource,
    modelTypeOf,
    parameterTypeLabel,
    protocolLabel,
    upstreamStatusLabel,
} from "../../composables/_model-meta";

const CONTEXT_MAX = 2_147_483_647;
const CONTEXT_STEP = 1_024;
const CONTEXT_PRESETS = [
    0,
    8_192,
    16_384,
    32_768,
    65_536,
    131_072,
    262_144,
    524_288,
    1_048_576,
    2_097_152,
    4_194_304,
    8_388_608,
    16_777_216,
    33_554_432,
    67_108_864,
    134_217_728,
    268_435_456,
    536_870_912,
    1_073_741_824,
    CONTEXT_MAX,
] as const;

const EXTENSION_OPTIONS = [
    { label: "temperature", value: "temperature" },
    { label: "top_p", value: "top_p" },
    { label: "max_tokens", value: "max_tokens" },
    { label: "stop", value: "stop" },
    { label: "response_format", value: "response_format" },
    { label: "tools", value: "tools" },
    { label: "thinking", value: "thinking" },
    { label: "reasoning_effort", value: "reasoning_effort" },
];

const FEATURES = [
    {
        code: "tools",
        description: "仅开启模型使用工具的能力；是否可用取决于模型本身。",
    },
    {
        code: "vision",
        description: "仅开启图片上传与视觉识别能力；实际识别效果取决于模型本身。",
    },
    {
        code: "reasoning",
        description: "仅开启深度思考能力；具体效果取决于模型本身。",
    },
    {
        code: "web-search",
        description: "仅开启内置联网搜索能力；是否支持取决于模型本身。",
    },
    {
        code: "image",
        description: "仅开启图片生成能力；实际生成质量取决于模型本身。",
    },
    {
        code: "video",
        description: "仅开启视频识别配置；实际识别能力取决于模型本身。",
    },
] as const;

type CustomModelDialogProps = {
    catalog?: AiProviderModelDescriptor;
    channelId: string;
    model?: AiModel;
    onClose: () => void;
    onSaved: () => void;
    provider: AiProviderDescriptor;
    route?: AiChannelModel;
};

type CustomModelForm = {
    contextWindow?: number;
    displayName?: string;
    extensions?: string[];
    modelId: string;
    modelType?: string;
};

function catalogParameters(catalog?: AiProviderModelDescriptor): string[] {
    const parameters = catalog?.parameterSchema?.parameters;

    return Array.isArray(parameters) ? parameters.filter((value): value is string => typeof value === "string") : [];
}

function contextSliderIndex(value: number): number {
    if (value <= 0) {
        return 0;
    }

    let closest = 0;
    for (let index = 1; index < CONTEXT_PRESETS.length; index += 1) {
        if (Math.abs(CONTEXT_PRESETS[index] - value) < Math.abs(CONTEXT_PRESETS[closest] - value)) {
            closest = index;
        }
    }
    return closest;
}

function contextPresetAt(index: number): number {
    return CONTEXT_PRESETS[index] ?? 0;
}

export function CustomModelDialog({
    catalog,
    channelId,
    model,
    onClose,
    onSaved,
    provider,
    route,
}: CustomModelDialogProps) {
    const prompt = useMessagePrompt();
    const [form] = Form.useForm();
    const [contextWindow, setContextWindow] = useState(model?.contextWindow ?? catalog?.contextWindow ?? 0);
    const [features, setFeatures] = useState<string[]>(() =>
        model ? modelFeatures(model) : (catalog?.features ?? []),
    );
    const [pending, setPending] = useState(false);
    const editing = Boolean(model);
    // 上游同步的模型参数只读展示，只有自建模型允许修改。
    const readOnly = editing && modelSource(model) !== "manual";
    const currentModelType = model ? modelTypeOf(model) : (catalog?.modelType ?? "unknown");
    const modelTypeOptions = useMemo(() => {
        const supported = new Set((provider.modelTypes ?? []).filter(Boolean));
        return supported.size > 0
            ? MODEL_TYPE_OPTIONS.filter((option) => supported.has(option.value))
            : MODEL_TYPE_OPTIONS;
    }, [provider.modelTypes]);
    const defaultModelType = modelTypeOptions.some((option) => option.value === currentModelType)
        ? currentModelType
        : modelTypeOptions.some((option) => option.value === catalog?.modelType)
          ? (catalog?.modelType ?? "chat")
          : (modelTypeOptions[0]?.value ?? "chat");
    const featureOptions = useMemo(() => {
        if (!provider.capabilities) {
            return FEATURES;
        }
        const available = new Set(
            provider.capabilities
                .filter((capability) => capability.status === "available")
                .map((capability) => capability.code),
        );
        return FEATURES.filter((feature) => available.has(feature.code) || features.includes(feature.code));
    }, [features, provider.capabilities]);

    const toggleFeature = (code: string) => {
        setFeatures((current) =>
            current.includes(code) ? current.filter((item) => item !== code) : [...current, code],
        );
    };

    const submit = async (values: CustomModelForm) => {
        const upstreamModelKey = values.modelId.trim();
        const logicalName =
            editing && model?.logicalName
                ? model.logicalName
                : upstreamModelKey.startsWith(`${provider.provider}/`)
                  ? upstreamModelKey
                  : `${provider.provider}/${upstreamModelKey}`;
        if (logicalName.length > 128) {
            prompt.error({ content: "模型逻辑名称不能超过 128 个字符。" });
            return;
        }

        const modelType = values.modelType || defaultModelType;
        if (!modelTypeOptions.some((option) => option.value === modelType)) {
            prompt.error({ content: "当前服务商不支持所选的模型类型。" });
            return;
        }
        const parameters = values.extensions ?? [];
        const currentCapabilities = Object.fromEntries(
            Object.entries(model?.capabilities ?? {}).filter(
                ([key]) => !MODEL_TYPE_OPTIONS.some((option) => option.value === key),
            ),
        );
        const existingDetails =
            model?.capabilities && typeof model.capabilities[modelType] === "object"
                ? (model.capabilities[modelType] as Record<string, unknown>)
                : {};
        const capabilities = {
            ...currentCapabilities,
            [modelType]: {
                ...existingDetails,
                ...(catalog
                    ? {
                          catalog: catalog.catalog ?? {},
                          modalities: {
                              input: catalog.inputModalities ?? [],
                              output: catalog.outputModalities ?? [],
                          },
                          source: catalog.source ?? "provider-documented",
                      }
                    : {}),
                features,
                parameters,
                source: catalog ? (catalog.source ?? "provider-documented") : "manual",
                type: modelType,
            },
        };
        const update = {
            capabilities,
            contextWindow: contextWindow > 0 ? contextWindow : undefined,
            displayName: values.displayName?.trim() || catalog?.displayName?.trim() || upstreamModelKey,
            parameterSchema: { ...(catalog?.parameterSchema ?? {}), parameters },
        };
        const catalogBlocked = catalog?.adaptationStatus === "PLACEHOLDER" || catalog?.adaptationStatus === "RETIRED";
        setPending(true);
        let createdModel: AiModel | undefined;
        try {
            if (editing && model) {
                await updateAiModel(model.id, update);
                if (route && route.upstreamModelKey !== upstreamModelKey) {
                    await updateAiChannelModel(route.id, { upstreamModelKey });
                } else if (!route) {
                    await createAiChannelModel({
                        channelId,
                        enabled: true,
                        modelId: model.id,
                        providerMetadata: { source: catalog ? "provider-documented" : "manual" },
                        upstreamModelKey,
                    });
                }
                prompt.success({ content: catalog ? "模型已接入渠道。" : "模型已更新。" });
            } else {
                createdModel = await createAiModel({
                    ...update,
                    logicalName,
                    status: catalogBlocked ? "disabled" : "active",
                });
                await createAiChannelModel({
                    channelId,
                    enabled: true,
                    modelId: createdModel.id,
                    providerMetadata: { source: catalog ? "provider-documented" : "manual" },
                    upstreamModelKey,
                });
                prompt.success({ content: catalog ? "官方模型已接入渠道。" : "自定义模型已创建。" });
            }
            onSaved();
            onClose();
        } catch (error) {
            if (createdModel) {
                await deleteAiModel(createdModel.id).catch(() => undefined);
            }
            prompt.error({
                content: consoleErrorMessage(error, editing ? "模型更新失败。" : "自定义模型创建失败。"),
            });
        } finally {
            setPending(false);
        }
    };

    const close = () => {
        if (!pending) {
            onClose();
        }
    };

    return (
        <GlobalDialog
            footer={
                readOnly ? (
                    <div className="flex items-center justify-end">
                        <Button onClick={close} size="large" variant="outline">
                            关闭
                        </Button>
                    </div>
                ) : (
                    <IdentityDialogFooter
                        onCancel={close}
                        onSubmit={() => form.submit()}
                        pending={pending}
                        submitLabel="确认"
                    />
                )
            }
            onClose={close}
            open
            title={
                readOnly
                    ? "查看模型参数"
                    : editing
                      ? catalog
                          ? "配置官方模型参数"
                          : "修改自定义 AI 模型"
                      : catalog
                        ? "接入官方模型"
                        : "创建自定义 AI 模型"
            }
            width={720}
        >
            {readOnly && model ? (
                <UpstreamModelParameters catalog={catalog} model={model} provider={provider} route={route} />
            ) : (
                <Form
                    form={form}
                    initialData={{
                        displayName: model?.displayName ?? catalog?.displayName ?? "",
                        extensions: model ? modelParameters(model) : catalogParameters(catalog),
                        modelId: route?.upstreamModelKey ?? catalog?.modelId ?? "",
                        modelType: defaultModelType,
                    }}
                    labelAlign="top"
                    layout="vertical"
                    onSubmit={({ validateResult }) => {
                        if (validateResult === true) {
                            void submit(form.getFieldsValue(true) as CustomModelForm);
                        }
                    }}
                >
                    <Form.FormItem
                        label="模型 ID"
                        name="modelId"
                        rules={[
                            { message: "请输入模型 ID。", required: true, whitespace: true },
                            { message: "模型 ID 不能超过 128 个字符。", max: 128 },
                        ]}
                    >
                        <Input disabled={Boolean(catalog)} placeholder="请输入上游模型 ID，例如 deepseek-custom" />
                    </Form.FormItem>
                    <Form.FormItem label="模型展示名称" name="displayName">
                        <Input placeholder="用于模型列表的展示名称" />
                    </Form.FormItem>
                    <section className="mt-1">
                        <div className="mb-2 text-sm font-medium">最大上下文窗口</div>
                        <div className="grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_240px]">
                            <div className="min-w-0 px-3">
                                <Slider
                                    aria-label="最大上下文窗口"
                                    label={false}
                                    max={CONTEXT_PRESETS.length - 1}
                                    min={0}
                                    onChange={(value) =>
                                        setContextWindow(contextPresetAt(Array.isArray(value) ? value[0] : value))
                                    }
                                    step={1}
                                    value={contextSliderIndex(contextWindow)}
                                />
                            </div>
                            <InputNumber
                                decimalPlaces={0}
                                max={CONTEXT_MAX}
                                min={0}
                                onChange={(value) => setContextWindow(Number(value) || 0)}
                                placeholder="请输入 Token 数量"
                                step={CONTEXT_STEP}
                                style={{ width: "100%" }}
                                suffix="tokens"
                                value={contextWindow}
                            />
                        </div>
                        <p className="mt-1 mb-0 text-xs text-[var(--td-text-color-placeholder)]">
                            拖动滑块快速选择，右侧可精确填写；当前 {formatTokenLimit(contextWindow)}，0 表示不声明。
                        </p>
                    </section>
                    <Form.FormItem label="扩展参数" name="extensions">
                        <Select
                            filterable
                            multiple
                            options={EXTENSION_OPTIONS}
                            placeholder="选择要启用的扩展参数"
                            valueType="value"
                        />
                    </Form.FormItem>
                    <p className="-mt-2 mb-4 text-xs text-[var(--td-text-color-placeholder)]">
                        仅记录模型支持的参数，配置错误可能导致请求失败。
                    </p>

                    <div className="flex flex-col gap-5">
                        {featureOptions.map((feature) => (
                            <div className="flex items-start justify-between gap-6" key={feature.code}>
                                <div className="min-w-0">
                                    <div className="text-sm font-medium">{MODEL_FEATURE_LABELS[feature.code]}</div>
                                    <p className="mt-1 mb-0 text-xs leading-5 text-[var(--td-text-color-placeholder)]">
                                        {feature.description}
                                    </p>
                                </div>
                                <Switch
                                    aria-label={MODEL_FEATURE_LABELS[feature.code]}
                                    onChange={(value) => {
                                        if (typeof value === "boolean" && value !== features.includes(feature.code)) {
                                            toggleFeature(feature.code);
                                        }
                                    }}
                                    size="small"
                                    value={features.includes(feature.code)}
                                />
                            </div>
                        ))}
                    </div>

                    <Form.FormItem
                        className="mt-5"
                        label="模型类型"
                        name="modelType"
                        rules={[{ message: "请选择模型类型。", required: true }]}
                    >
                        <Select options={modelTypeOptions} placeholder="请选择模型类型" valueType="value" />
                    </Form.FormItem>
                </Form>
            )}
        </GlobalDialog>
    );
}

type UpstreamModelParametersProps = {
    catalog?: AiProviderModelDescriptor;
    model: AiModel;
    provider: AiProviderDescriptor;
    route?: AiChannelModel;
};

const SECONDS_TO_MILLISECONDS = 1000;

const TOKEN_METRIC_TYPES = new Set(["chat", "embedding", "rerank"]);

const DEFAULT_OUTPUT_MODALITIES: Record<string, string> = {
    chat: "文本",
    embedding: "向量",
    image: "图片",
    video: "视频",
    audio: "音频",
    "3d": "3D",
    rerank: "分数",
};

function catalogStringList(catalog: AiProviderModelDescriptor | undefined, key: string): string[] {
    const value = catalog?.catalog?.[key];

    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function catalogNumber(catalog: AiProviderModelDescriptor | undefined, key: string): number | undefined {
    const value = catalog?.catalog?.[key];

    return typeof value === "number" && value > 0 ? value : undefined;
}

function UpstreamModelParameters({ catalog, model, provider, route }: UpstreamModelParametersProps) {
    const modelType = catalog?.modelType ?? modelTypeOf(model);
    const typeLabel = MODEL_TYPE_LABELS[modelType] ?? (modelType === "unknown" ? "未声明" : modelType);
    const modelId =
        route?.upstreamModelKey?.trim() || catalog?.modelId?.trim() || model.logicalName?.trim() || model.id;
    const displayName = catalog?.displayName?.trim() || model.displayName?.trim() || modelId;
    const contextWindow = catalog?.contextWindow ?? model.contextWindow;
    const maxOutputTokens = catalog?.maxOutputTokens ?? model.maxOutputTokens;
    const catalogFeatures = catalog?.features ?? [];
    const features = catalogFeatures.length > 0 ? catalogFeatures : modelFeatures(model);
    const modalities = modelModalities(model);
    const catalogInput = catalog?.inputModalities ?? [];
    const catalogOutput = catalog?.outputModalities ?? [];
    const inputModalities = catalogInput.length > 0 ? catalogInput : modalities.input;
    const outputModalities = catalogOutput.length > 0 ? catalogOutput : modalities.output;
    const protocols = modelProtocols(model);
    const status = modelCatalogStatus(model) ?? catalog?.adaptationStatus;
    const createdAt = modelCatalogCreated(model);
    const createdAtText = createdAt
        ? formatDateTime(new Date(createdAt * SECONDS_TO_MILLISECONDS).toISOString())
        : undefined;
    const description = catalog?.description?.trim() || modelDescription(model);
    const catalogSchema = catalog?.parameterSchema;
    const schema = catalogSchema && Object.keys(catalogSchema).length > 0 ? catalogSchema : model.parameterSchema;
    const parameterGroups = modelParameterGroups(schema);
    const maxInputTokens = catalogNumber(catalog, "maxInputTokens");
    const taskTypes = catalogStringList(catalog, "taskTypes");
    const defaultConcurrency = catalogNumber(catalog, "defaultConcurrency");
    const outputDimension = catalogNumber(catalog, "outputDimension");
    const tokenMetricsApplicable = TOKEN_METRIC_TYPES.has(modelType);
    const outputTokensApplicable = modelType === "chat" || modelType === "rerank";
    const items: Array<{ label: string; value: ReactNode }> = [
        { label: "模型 ID", value: <span className="font-mono text-xs break-all">{modelId}</span> },
        { label: "展示名称", value: displayName },
        { label: "模型类型", value: typeLabel },
        { label: "服务商", value: provider.displayName },
        {
            label: "上下文窗口",
            value:
                contextWindow && contextWindow > 0
                    ? formatTokenLimit(contextWindow)
                    : tokenMetricsApplicable
                      ? "上游未声明"
                      : "不适用",
        },
        {
            label: "最大输入",
            value:
                maxInputTokens && maxInputTokens > 0
                    ? formatTokenLimit(maxInputTokens)
                    : tokenMetricsApplicable
                      ? "上游未声明"
                      : "不适用",
        },
        {
            label: "最大输出",
            value:
                maxOutputTokens && maxOutputTokens > 0
                    ? formatTokenLimit(maxOutputTokens)
                    : outputTokensApplicable
                      ? "上游未声明"
                      : "不适用",
        },
        {
            label: "输入模态",
            value: inputModalities.length > 0 ? inputModalities.map(modalityLabel).join(" / ") : "上游未声明",
        },
        {
            label: "输出模态",
            value:
                outputModalities.length > 0
                    ? outputModalities.map(modalityLabel).join(" / ")
                    : (DEFAULT_OUTPUT_MODALITIES[modelType] ?? "上游未声明"),
        },
    ];
    if (taskTypes.length > 0) {
        items.push({ label: "任务类型", value: taskTypes.join(" / ") });
    } else if (!tokenMetricsApplicable) {
        items.push({ label: "任务类型", value: "上游未声明" });
    }
    if (defaultConcurrency) {
        items.push({ label: "默认并发", value: String(defaultConcurrency) });
    }
    if (outputDimension) {
        items.push({ label: "输出维度", value: String(outputDimension) });
    }
    if (protocols.length > 0) {
        items.push({ label: "协议", value: protocols.map(protocolLabel).join(" / ") });
    }
    if (status) {
        items.push({ label: "上游状态", value: upstreamStatusLabel(status) });
    }
    if (createdAtText) {
        items.push({ label: "上游创建时间", value: createdAtText });
    }

    return (
        <div className="flex flex-col gap-5">
            <DescriptionGrid columns={2} items={items} />

            <section>
                <div className="mb-2 text-sm font-medium">上游扩展参数</div>
                {parameterGroups.length === 0 ? (
                    <p className="m-0 text-sm text-[var(--td-text-color-secondary)]">上游未声明扩展参数。</p>
                ) : (
                    <div className="flex flex-col gap-3">
                        {parameterGroups.map((group) => (
                            <div key={group.mediaType ?? "generic"}>
                                <div className="mb-1.5 text-xs font-medium text-[var(--td-text-color-secondary)]">
                                    {mediaTypeLabel(group.mediaType)}
                                </div>
                                <div className="flex flex-col divide-y divide-[var(--td-border-level-1-color)] overflow-hidden rounded-lg border border-[var(--td-border-level-1-color)]">
                                    {group.parameters.map((parameter) => (
                                        <ParameterRow key={parameter.name} parameter={parameter} />
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            <section>
                <div className="mb-2 text-sm font-medium">能力特性</div>
                {features.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                        {features.map((feature) => (
                            <Tag key={feature} size="small" variant="light">
                                {MODEL_FEATURE_LABELS[feature] ?? feature}
                            </Tag>
                        ))}
                    </div>
                ) : (
                    <p className="m-0 text-sm text-[var(--td-text-color-secondary)]">上游未声明能力特性。</p>
                )}
            </section>

            {description ? (
                <p className="m-0 text-sm leading-6 text-[var(--td-text-color-secondary)]">{description}</p>
            ) : null}
        </div>
    );
}

function ParameterRow({ parameter }: { parameter: ModelParameterDefinition }) {
    const range =
        parameter.min !== undefined && parameter.max !== undefined
            ? `${parameter.min} – ${parameter.max}`
            : parameter.min !== undefined
              ? `≥ ${parameter.min}`
              : parameter.max !== undefined
                ? `≤ ${parameter.max}`
                : undefined;
    const constraint = parameter.enumValues.length > 0 ? parameter.enumValues.join(" / ") : range;
    const constraintLabel = parameter.enumValues.length > 0 ? "可选值" : "取值范围";

    return (
        <div className="flex flex-col gap-1 px-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-medium break-all">{parameter.name}</span>
                <span className="flex items-center gap-1">
                    {parameter.required ? (
                        <Tag size="small" theme="warning" variant="light">
                            必填
                        </Tag>
                    ) : null}
                    {parameter.type ? (
                        <Tag size="small" variant="light">
                            {parameterTypeLabel(parameter.type)}
                        </Tag>
                    ) : null}
                </span>
            </div>
            {parameter.defaultValue !== undefined || constraint ? (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--td-text-color-secondary)]">
                    {parameter.defaultValue !== undefined ? <span>默认 {parameter.defaultValue}</span> : null}
                    {constraint ? (
                        <span className="break-all">
                            {constraintLabel} {constraint}
                        </span>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}
