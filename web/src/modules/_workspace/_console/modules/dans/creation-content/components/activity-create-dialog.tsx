"use client";

import { useMemo, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { Alert, Button, DatePicker, Form, Input, Select, Textarea } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { IdentityDialogFooter } from "@/modules/_workspace/_console/modules/identity/components/identity-dialog-footer";

import { instantValue } from "../../composables/_billing-meta";
import { type ActivityUpsertInput, createActivity, listCatalogEntries } from "../../composables/_dans";

type ActivityCreateDialogProps = {
    onClose: () => void;
    onSaved: () => void;
};

type ActivityCreateForm = {
    categoryKey?: string;
    description?: string;
    endsAt?: string;
    rules?: string;
    startsAt?: string;
    title?: string;
};

// 创建私有活动草稿并从平台分类目录选择分类。
export function ActivityCreateDialog({ onClose, onSaved }: ActivityCreateDialogProps) {
    const prompt = useMessagePrompt();
    const [form] = Form.useForm();
    const [pending, setPending] = useState(false);
    const categoriesQuery = useQuery({
        queryFn: () => listCatalogEntries("explore_category"),
        queryKey: ["dans", "creation", "explore-categories"],
    });
    const categoryOptions = useMemo(
        () =>
            (categoriesQuery.data ?? [])
                .filter((entry) => Boolean(entry.entryKey) && entry.enabled !== false)
                .sort((left, right) => {
                    const order =
                        (left.sortOrder ?? Number.MAX_SAFE_INTEGER) - (right.sortOrder ?? Number.MAX_SAFE_INTEGER);

                    if (order !== 0) {
                        return order;
                    }

                    return (left.label ?? left.entryKey ?? "").localeCompare(
                        right.label ?? right.entryKey ?? "",
                        "zh-CN",
                    );
                })
                .map((entry) => ({
                    label: entry.label ?? entry.entryKey ?? "未命名分类",
                    value: entry.entryKey ?? "",
                })),
        [categoriesQuery.data],
    );

    const submit = async (values: ActivityCreateForm) => {
        const title = values.title?.trim();

        if (!title) {
            prompt.error({ content: "请输入活动标题。" });
            return;
        }

        const input: ActivityUpsertInput = {
            categoryKey: values.categoryKey || undefined,
            description: values.description?.trim() || undefined,
            endsAt: instantValue(values.endsAt),
            rules: values.rules?.trim() || undefined,
            startsAt: instantValue(values.startsAt),
            title,
        };

        setPending(true);
        try {
            await createActivity(input);
            prompt.success({ content: "活动已创建。" });
            onSaved();
            onClose();
        } catch (error) {
            prompt.error({
                content: consoleErrorMessage(error, "活动创建失败。"),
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
                    submitLabel="创建"
                />
            }
            onClose={close}
            open
            title="新建活动"
            width={760}
        >
            <Form
                form={form}
                initialData={{
                    categoryKey: undefined,
                    description: "",
                    endsAt: undefined,
                    rules: "",
                    startsAt: undefined,
                    title: "",
                }}
                labelAlign="top"
                layout="vertical"
                onSubmit={({ validateResult }) => {
                    if (validateResult === true) {
                        void submit(form.getFieldsValue(true) as ActivityCreateForm);
                    }
                }}
            >
                <Alert className="mb-4" message="新建活动先保存为私有草稿，审核通过并上架后公开。" theme="info" />

                <Form.FormItem
                    label="活动标题"
                    name="title"
                    rules={[
                        { message: "请输入活动标题。", required: true, whitespace: true },
                        { max: 512, message: "活动标题不能超过 512 个字符。" },
                    ]}
                >
                    <Input maxlength={512} placeholder="请输入活动标题" />
                </Form.FormItem>

                <Form.FormItem help="分类来自平台的活动分类目录。" label="活动分类" name="categoryKey">
                    <Select
                        clearable
                        filterable
                        loading={categoriesQuery.isPending}
                        options={categoryOptions}
                        placeholder="可选，选择一个活动分类"
                    />
                </Form.FormItem>

                {categoriesQuery.error ? (
                    <Alert
                        className="mb-4"
                        message={`活动分类加载失败：${consoleErrorMessage(categoriesQuery.error)}。仍可不选分类创建活动。`}
                        operation={
                            <Button onClick={() => void categoriesQuery.refetch()} size="small" variant="text">
                                重试
                            </Button>
                        }
                        theme="error"
                    />
                ) : null}

                <Form.FormItem label="活动描述" name="description">
                    <Textarea autosize={{ maxRows: 5, minRows: 3 }} placeholder="说明活动主题和参与方式" />
                </Form.FormItem>

                <Form.FormItem label="活动规则" name="rules">
                    <Textarea autosize={{ maxRows: 8, minRows: 4 }} placeholder="填写投稿要求、评选规则等" />
                </Form.FormItem>

                <div className="grid gap-x-4 md:grid-cols-2">
                    <Form.FormItem
                        label="开始时间"
                        name="startsAt"
                        rules={[
                            {
                                validator: (value) => {
                                    const startsAt = timeMillis(value);
                                    const endsAt = timeMillis(form.getFieldValue("endsAt"));

                                    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || startsAt < endsAt) {
                                        return true;
                                    }

                                    return { message: "开始时间必须早于结束时间。", result: false };
                                },
                            },
                        ]}
                    >
                        <DatePicker
                            clearable
                            enableTimePicker
                            format="YYYY-MM-DD HH:mm:ss"
                            placeholder="请选择开始时间"
                            style={{ width: "100%" }}
                            valueType="YYYY-MM-DD HH:mm:ss"
                        />
                    </Form.FormItem>
                    <Form.FormItem
                        label="结束时间"
                        name="endsAt"
                        rules={[
                            {
                                validator: (value) => {
                                    const startsAt = timeMillis(form.getFieldValue("startsAt"));
                                    const endsAt = timeMillis(value);

                                    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt > startsAt) {
                                        return true;
                                    }

                                    return { message: "结束时间必须晚于开始时间。", result: false };
                                },
                            },
                        ]}
                    >
                        <DatePicker
                            clearable
                            enableTimePicker
                            format="YYYY-MM-DD HH:mm:ss"
                            placeholder="请选择结束时间"
                            style={{ width: "100%" }}
                            valueType="YYYY-MM-DD HH:mm:ss"
                        />
                    </Form.FormItem>
                </div>
            </Form>
        </GlobalDialog>
    );
}

// 统一把表单时间转为时间戳，空值按未设置处理以允许不设周期。
function timeMillis(value: unknown): number {
    const instant = instantValue(value as string | Date | null);

    return instant ? Date.parse(instant) : Number.NaN;
}
