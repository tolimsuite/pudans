"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Form, Input, Select, TagInput, Textarea } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";

import { CREATE_CATEGORY_QUERY_KEY, CREATE_MY_TEMPLATES_QUERY_KEY } from "../composables/_create";
import {
    type CreateTemplateDraftInput,
    createTemplateDraft,
    listPublicCategories,
} from "../composables/_public-content";

type TemplatePublishDialogProps = {
    generationTaskId: string;
    onClose: () => void;
    resultAssetId: string;
};

type TemplatePublishForm = {
    categoryKey?: string;
    description?: string;
    tags?: (string | number)[];
    title?: string;
};

// 发布只补充展示字段，提示词与参数仍由可信的生成记录推导。
export function TemplatePublishDialog({ generationTaskId, onClose, resultAssetId }: TemplatePublishDialogProps) {
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const [form] = Form.useForm();
    const categoriesQuery = useQuery({
        queryFn: listPublicCategories,
        queryKey: CREATE_CATEGORY_QUERY_KEY,
    });
    const categories = (categoriesQuery.data ?? []).map((category) => ({
        label: category.label,
        value: category.key,
    }));
    const publishMutation = useMutation({
        mutationFn: (input: CreateTemplateDraftInput) => createTemplateDraft(input),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error, "模板发布失败，请稍后重试。") }),
        onSuccess: () => {
            prompt.success("模板草稿已创建，可在「我的模板」中提交审核。");
            void queryClient.invalidateQueries({ queryKey: CREATE_MY_TEMPLATES_QUERY_KEY });
            onClose();
        },
    });

    const submit = (values: TemplatePublishForm) => {
        const title = values.title?.trim();

        if (!title) {
            prompt.error({ content: "请输入模板标题。" });
            return;
        }

        publishMutation.mutate({
            categoryKey: values.categoryKey || undefined,
            description: values.description?.trim() || undefined,
            generationTaskId,
            resultAssetId,
            tags: normalizedTags(values.tags),
            title,
        });
    };

    const close = () => {
        if (!publishMutation.isPending) {
            onClose();
        }
    };

    return (
        <GlobalDialog
            confirmLoading={publishMutation.isPending}
            footer={
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                    <Button disabled={publishMutation.isPending} onClick={close} variant="outline">
                        取消
                    </Button>
                    <Button
                        disabled={publishMutation.isPending}
                        loading={publishMutation.isPending}
                        onClick={() => form.submit()}
                        theme="primary"
                    >
                        发布为模板
                    </Button>
                </div>
            }
            onClose={close}
            open
            title="发布为 AI 模板"
            width={680}
        >
            <Form
                form={form}
                initialData={{ tags: [] }}
                labelAlign="top"
                layout="vertical"
                onSubmit={({ validateResult }) => {
                    if (validateResult === true) {
                        submit(form.getFieldsValue(true) as TemplatePublishForm);
                    }
                }}
            >
                <Alert
                    className="mb-4"
                    message="模板会沿用当前生成记录的提示词、模型与生成参数，创建后先进入草稿状态，提交审核通过并上架后才会公开。"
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
                <Form.FormItem label="模板描述" name="description">
                    <Textarea autosize={{ maxRows: 5, minRows: 3 }} placeholder="说明模板适用场景和效果" />
                </Form.FormItem>
                <Form.FormItem
                    help={
                        categoriesQuery.isError
                            ? `分类加载失败：${consoleErrorMessage(categoriesQuery.error)}`
                            : "分类来自平台的探索分类目录。"
                    }
                    label="模板分类"
                    name="categoryKey"
                >
                    <Select
                        clearable
                        filterable
                        loading={categoriesQuery.isPending}
                        options={categories}
                        placeholder="可选，选择一个探索分类"
                    />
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
