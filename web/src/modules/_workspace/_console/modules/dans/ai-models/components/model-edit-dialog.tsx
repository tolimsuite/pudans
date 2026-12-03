"use client";

import { useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { Alert, Form, Input, Select, Textarea } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { IdentityDialogFooter } from "@/modules/_workspace/_console/modules/identity/components/identity-dialog-footer";

import { DescriptionGrid } from "../../../../components/description-grid";
import { consoleErrorMessage } from "../../../../composables/_errors";
import { createAiModel, updateAiModel } from "../../composables/_dans";
import { type ModelMatrixRow, matrixModalityLabel, modelCreateInput } from "../../composables/_model-matrix";
import { formatTokenLimit } from "../../composables/_model-meta";
import { AI_MODELS_KEY } from "../../composables/_query-keys";

type ModelEditDialogProps = {
    onClose: () => void;
    onSaved: () => void;
    row: ModelMatrixRow;
};

type ModelEditForm = {
    description?: string;
    displayName?: string;
    status?: string;
};

export function ModelEditDialog({ onClose, onSaved, row }: ModelEditDialogProps) {
    const prompt = useMessagePrompt();
    const [form] = Form.useForm();
    const queryClient = useQueryClient();
    const [pending, setPending] = useState(false);
    const statusOptions = [
        { disabled: !row.toggleable, label: "启用", value: "active" },
        { label: "停用", value: "disabled" },
    ];

    const submit = async (values: ModelEditForm) => {
        const displayName = values.displayName?.trim();
        if (!displayName) {
            return;
        }
        const status = values.status === "active" && row.toggleable ? "active" : "disabled";
        setPending(true);
        try {
            if (row.persistedModel) {
                await updateAiModel(row.persistedModel.id, {
                    description: values.description?.trim() ?? "",
                    displayName,
                    status,
                });
                prompt.success({ content: "模型已更新。" });
            } else {
                await createAiModel({
                    ...modelCreateInput(row, status),
                    description: values.description?.trim() || undefined,
                    displayName,
                });
                prompt.success({ content: "模型已登记。" });
            }
            await queryClient.invalidateQueries({ queryKey: AI_MODELS_KEY });
            onSaved();
            onClose();
        } catch (error) {
            prompt.error({
                content: consoleErrorMessage(error, row.persistedModel ? "模型更新失败。" : "模型登记失败。"),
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
                    submitLabel="保存"
                />
            }
            onClose={close}
            open
            title="编辑模型"
            width={720}
        >
            <div className="flex flex-col gap-4">
                <DescriptionGrid
                    columns={3}
                    items={[
                        { label: "模型 ID", value: <span className="font-mono text-xs">{row.modelId}</span> },
                        { label: "服务商", value: row.providerLabel },
                        { label: "模态", value: matrixModalityLabel(row.modelType) },
                        { label: "上下文", value: formatTokenLimit(row.contextWindow) },
                        { label: "最大输出", value: formatTokenLimit(row.maxOutputTokens) },
                        { label: "官方状态", value: row.adaptationStatus ?? "已发布" },
                    ]}
                />
                {!row.persistedModel ? (
                    <Alert
                        message="该模型来自服务商官方目录。保存后会登记为平台逻辑模型；在配置真实渠道前，平台不会产生可用路由。"
                        theme="info"
                    />
                ) : null}
                <Form
                    form={form}
                    initialData={{
                        description: row.description ?? "",
                        displayName: row.displayName,
                        status: row.toggleable && row.enabled ? "active" : "disabled",
                    }}
                    labelAlign="top"
                    layout="vertical"
                    onSubmit={({ validateResult }) => {
                        if (validateResult === true) {
                            void submit(form.getFieldsValue(true) as ModelEditForm);
                        }
                    }}
                >
                    <div className="grid gap-x-4 md:grid-cols-2">
                        <Form.FormItem
                            label="模型展示名称"
                            name="displayName"
                            rules={[
                                { message: "请输入模型展示名称。", required: true, whitespace: true },
                                { message: "模型展示名称不能超过 255 个字符。", max: 255 },
                            ]}
                        >
                            <Input maxlength={255} placeholder="例如 DeepSeek V4.1 Flash" />
                        </Form.FormItem>
                        <Form.FormItem label="平台状态" name="status">
                            <Select options={statusOptions} valueType="value" />
                        </Form.FormItem>
                    </div>
                    <Form.FormItem label="模型说明" name="description">
                        <Textarea
                            autosize={{ maxRows: 5, minRows: 3 }}
                            maxlength={1000}
                            placeholder="用于控制台展示的模型说明"
                        />
                    </Form.FormItem>
                </Form>
            </div>
        </GlobalDialog>
    );
}
