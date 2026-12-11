"use client";

import { useEffect, useMemo, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Form, Input, Select, TagInput, Textarea } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { IdentityDialogFooter } from "@/modules/_workspace/_console/modules/identity/components/identity-dialog-footer";
import { listWorkspaceAssets } from "@/modules/_workspace/_index/composables/_workspace-assets";

import {
    type Template,
    type TemplateCreateInput,
    type TemplateUpdateInput,
    createTemplate,
    updateTemplate,
} from "../../composables/_dans";
import { useExploreCategoryOptions } from "../composables/_explore-categories";
import { ExploreCategoryField } from "./explore-category-field";

type TemplateEditDialogProps = {
    onClose: () => void;
    onSaved: () => void;
    template?: Template;
};

type TemplateMediaType = "image" | "video";

type TemplateEditForm = {
    categoryKey?: string;
    coverAssetId?: string;
    description?: string;
    mediaType?: TemplateMediaType;
    parameterSchema?: string;
    prompt?: string;
    settings?: string;
    tags?: (string | number)[];
    title?: string;
};

const MEDIA_TYPE_OPTIONS = [
    { label: "图片", value: "image" },
    { label: "视频", value: "video" },
] as const;

// 创建模板补全生成参数与封面，编辑模式仍只调整内容元数据。
export function TemplateEditDialog({ onClose, onSaved, template }: TemplateEditDialogProps) {
    const prompt = useMessagePrompt();
    const [form] = Form.useForm();
    const [pending, setPending] = useState(false);
    const editing = Boolean(template);
    const categoriesQuery = useExploreCategoryOptions();
    const mediaType = Form.useWatch("mediaType", form) as TemplateMediaType | undefined;
    const coverAssetsQuery = useQuery({
        enabled: !editing && (mediaType === "image" || mediaType === "video"),
        queryFn: () => listWorkspaceAssets({ kind: mediaType ?? "image", limit: 100 }),
        queryKey: ["dans", "creation", "template-cover-assets", mediaType ?? "image"],
    });
    const coverOptions = useMemo(
        () =>
            (coverAssetsQuery.data?.items ?? []).flatMap((asset) =>
                asset.id
                    ? [
                          {
                              label: asset.name?.trim() ? `${asset.name.trim()} · ${asset.id}` : asset.id,
                              value: asset.id,
                          },
                      ]
                    : [],
            ),
        [coverAssetsQuery.data],
    );

    // 切换媒体类型后旧封面可能不再匹配，先清空由用户重新选择。
    useEffect(() => {
        if (!editing) {
            form.setFieldsValue({ coverAssetId: undefined });
        }
    }, [editing, form, mediaType]);

    const submit = async (values: TemplateEditForm) => {
        const title = values.title?.trim();

        if (!title) {
            prompt.error({ content: "请输入模板标题。" });
            return;
        }

        setPending(true);
        try {
            if (!template) {
                const selectedMediaType = values.mediaType;
                const promptValue = values.prompt?.trim();
                const coverAssetId = values.coverAssetId?.trim();

                if (selectedMediaType !== "image" && selectedMediaType !== "video") {
                    throw new Error("请选择媒体类型。");
                }
                if (!promptValue) {
                    throw new Error("请输入模板 Prompt。");
                }
                if (!coverAssetId) {
                    throw new Error("请选择封面资产。");
                }

                const input: TemplateCreateInput = {
                    categoryKey: values.categoryKey || undefined,
                    coverAssetId,
                    description: values.description?.trim() || undefined,
                    mediaType: selectedMediaType,
                    parameterSchema: parseJsonObject(values.parameterSchema, "参数 Schema"),
                    prompt: promptValue,
                    settings: parseJsonObject(values.settings, "生成参数"),
                    tags: normalizedTags(values.tags),
                    title,
                };

                await createTemplate(input);
                prompt.success({ content: "模板草稿已创建。" });
            } else {
                const input: TemplateUpdateInput = {
                    categoryKey: values.categoryKey || undefined,
                    description: values.description?.trim() || undefined,
                    tags: normalizedTags(values.tags),
                    title,
                };

                await updateTemplate(template.id, input);
                prompt.success({ content: "模板已更新。" });
            }
            onSaved();
            onClose();
        } catch (error) {
            prompt.error({
                content: consoleErrorMessage(error, template ? "模板更新失败。" : "模板创建失败。"),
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
            confirmLoading={pending}
            footer={
                <IdentityDialogFooter
                    onCancel={close}
                    onSubmit={() => form.submit()}
                    pending={pending}
                    submitLabel={editing ? "保存" : "创建"}
                />
            }
            onClose={close}
            open
            title={editing ? "编辑模板" : "新建模板"}
            width={760}
        >
            <Form
                form={form}
                initialData={
                    editing
                        ? {
                              categoryKey: template?.categoryKey,
                              description: template?.description ?? "",
                              tags: template?.tags ?? [],
                              title: template?.title ?? template?.name ?? "",
                          }
                        : {
                              categoryKey: undefined,
                              coverAssetId: undefined,
                              description: "",
                              mediaType: "image",
                              parameterSchema: "",
                              prompt: "",
                              settings: "",
                              tags: [],
                              title: "",
                          }
                }
                labelAlign="top"
                layout="vertical"
                onSubmit={({ validateResult }) => {
                    if (validateResult === true) {
                        void submit(form.getFieldsValue(true) as TemplateEditForm);
                    }
                }}
            >
                <Alert
                    className="mb-4"
                    message={
                        editing
                            ? "模板审核通过、上架或归档后不能编辑。此处只修改标题、描述、标签与分类，提示词和生成参数保持不变。"
                            : "新建模板会以私有草稿保存，审核通过并上架后才会出现在公开 AI 模板中。封面只能选择本人已登记且类型匹配的资产。"
                    }
                    theme="info"
                />

                <Form.FormItem
                    label="模板标题"
                    name="title"
                    rules={[
                        { message: "请输入模板标题。", required: true, whitespace: true },
                        { max: 512, message: "模板标题不能超过 512 个字符。" },
                    ]}
                >
                    <Input maxlength={512} placeholder="请输入模板标题" />
                </Form.FormItem>

                {!editing ? (
                    <>
                        <Form.FormItem
                            label="媒体类型"
                            name="mediaType"
                            rules={[{ message: "请选择媒体类型。", required: true }]}
                        >
                            <Select options={[...MEDIA_TYPE_OPTIONS]} placeholder="请选择媒体类型" />
                        </Form.FormItem>

                        <Form.FormItem
                            label="模板 Prompt"
                            name="prompt"
                            rules={[{ message: "请输入模板 Prompt。", required: true, whitespace: true }]}
                        >
                            <Textarea
                                autosize={{ maxRows: 8, minRows: 4 }}
                                placeholder="填写使用该模板时带入的完整提示词"
                            />
                        </Form.FormItem>

                        <Form.FormItem
                            help="只展示本人对应媒体类型的前 100 个资产。"
                            label="封面资产"
                            name="coverAssetId"
                            rules={[{ message: "请选择封面资产。", required: true }]}
                        >
                            <Select
                                clearable
                                filterable
                                loading={coverAssetsQuery.isPending}
                                options={coverOptions}
                                placeholder="请选择封面资产"
                            />
                        </Form.FormItem>
                        {coverAssetsQuery.isError ? (
                            <Alert
                                className="mb-4"
                                message={`封面资产加载失败：${consoleErrorMessage(coverAssetsQuery.error)}`}
                                operation={
                                    <Button onClick={() => void coverAssetsQuery.refetch()} size="small" variant="text">
                                        重试
                                    </Button>
                                }
                                theme="error"
                            />
                        ) : null}
                        {!coverAssetsQuery.isPending && !coverAssetsQuery.isError && coverOptions.length === 0 ? (
                            <Alert
                                className="mb-4"
                                message="当前媒体类型还没有可用的本人资产，请先在资产库上传并登记。"
                                theme="warning"
                            />
                        ) : null}
                    </>
                ) : null}

                <ExploreCategoryField
                    error={categoriesQuery.error}
                    help="分类来自平台的探索分类目录。"
                    label="模板分类"
                    loading={categoriesQuery.isPending}
                    onRetry={() => void categoriesQuery.refetch()}
                    options={categoriesQuery.options}
                    placeholder="可选，选择一个探索分类"
                />

                <Form.FormItem label="模板描述" name="description">
                    <Textarea autosize={{ maxRows: 5, minRows: 3 }} placeholder="说明模板适用场景和效果" />
                </Form.FormItem>

                <Form.FormItem help="输入标签后按回车添加，点击标签可移除。" label="模板标签" name="tags">
                    <TagInput placeholder="输入后回车添加" />
                </Form.FormItem>

                {!editing ? (
                    <>
                        <Form.FormItem help="JSON 对象；留空保存为 {}。" label="生成参数" name="settings">
                            <Textarea autosize={{ maxRows: 6, minRows: 3 }} placeholder='例如 {"ratio":"16:9"}' />
                        </Form.FormItem>

                        <Form.FormItem help="JSON 对象；留空保存为 {}。" label="参数 Schema" name="parameterSchema">
                            <Textarea
                                autosize={{ maxRows: 6, minRows: 3 }}
                                placeholder='例如 {"ratio":{"type":"string"}}'
                            />
                        </Form.FormItem>
                    </>
                ) : null}
            </Form>
        </GlobalDialog>
    );
}

function normalizedTags(values?: (string | number)[]): string[] {
    const tags = (values ?? []).map((value) => String(value).trim()).filter(Boolean);

    return [...new Set(tags)];
}

// 空输入保存为空对象，非对象 JSON 明确拒绝。
function parseJsonObject(value: string | undefined, label: string): Record<string, unknown> {
    const trimmed = value?.trim();

    if (!trimmed) {
        return {};
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(trimmed);
    } catch {
        throw new Error(`${label}必须是合法的 JSON 对象。`);
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(`${label}必须是 JSON 对象。`);
    }

    return parsed as Record<string, unknown>;
}
