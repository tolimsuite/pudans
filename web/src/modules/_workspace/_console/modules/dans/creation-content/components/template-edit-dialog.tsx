"use client";

import { useState } from "react";

import { Alert, Form, Input, TagInput, Textarea } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { IdentityDialogFooter } from "@/modules/_workspace/_console/modules/identity/components/identity-dialog-footer";

import { type Template, type TemplateUpdateInput, updateTemplate } from "../../composables/_dans";
import { useExploreCategoryOptions } from "../composables/_explore-categories";
import { ExploreCategoryField } from "./explore-category-field";

type TemplateEditDialogProps = {
    onClose: () => void;
    onSaved: () => void;
    template: Template;
};

type TemplateEditForm = {
    categoryKey?: string;
    description?: string;
    tags?: (string | number)[];
    title?: string;
};

// 编辑模板展示内容，提示词与生成参数仍由生成任务和模板定义维护。
export function TemplateEditDialog({ onClose, onSaved, template }: TemplateEditDialogProps) {
    const prompt = useMessagePrompt();
    const [form] = Form.useForm();
    const [pending, setPending] = useState(false);
    const categoriesQuery = useExploreCategoryOptions();

    const submit = async (values: TemplateEditForm) => {
        const title = values.title?.trim();

        if (!title) {
            prompt.error({ content: "请输入模板标题。" });
            return;
        }

        const input: TemplateUpdateInput = {
            categoryKey: values.categoryKey || undefined,
            description: values.description?.trim() || undefined,
            tags: normalizedTags(values.tags),
            title,
        };

        setPending(true);
        try {
            await updateTemplate(template.id, input);
            prompt.success({ content: "模板已更新。" });
            onSaved();
            onClose();
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "模板更新失败。") });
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
                    submitLabel="保存"
                />
            }
            onClose={close}
            open
            title="编辑模板"
            width={760}
        >
            <Form
                form={form}
                initialData={{
                    categoryKey: template.categoryKey,
                    description: template.description ?? "",
                    tags: template.tags ?? [],
                    title: template.title ?? template.name ?? "",
                }}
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
                    message="模板审核通过、上架或归档后不能编辑。此处只修改标题、描述、标签与分类，提示词和生成参数保持不变。"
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
            </Form>
        </GlobalDialog>
    );
}

// 标签输入允许数字，统一转成去重后的字符串数组提交。
function normalizedTags(values?: (string | number)[]): string[] {
    const tags = (values ?? []).map((value) => String(value).trim()).filter(Boolean);

    return [...new Set(tags)];
}
