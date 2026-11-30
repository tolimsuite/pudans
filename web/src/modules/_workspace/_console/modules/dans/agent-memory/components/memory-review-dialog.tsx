"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Form, Textarea } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";

import { consoleErrorMessage } from "../../../../composables/_errors";
import { IdentityDialogFooter } from "../../../identity/components/identity-dialog-footer";
import { type MemoryPoolItem, type MemoryReviewInput, approveMemory, rejectMemory } from "../../composables/_dans";

type MemoryReviewMode = "approve" | "reject";

type MemoryReviewFormValues = {
    generalizedContent?: string;
    reason?: string;
    summary?: string;
};

type MemoryReviewDialogProps = {
    id: string;
    memory: MemoryPoolItem;
    mode: MemoryReviewMode;
    onClose: () => void;
    onReviewed: () => void;
    poolStatus: string;
};

// 审核通过只提交填写的字段，留空由后端保留原摘要和泛化内容。
export function MemoryReviewDialog({ id, memory, mode, onClose, onReviewed, poolStatus }: MemoryReviewDialogProps) {
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const [form] = Form.useForm();
    const reviewMutation = useMutation({
        mutationFn: (input: MemoryReviewInput) =>
            mode === "approve" ? approveMemory(id, input) : rejectMemory(id, input),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error) }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["dans", "agent", "memory-pool", poolStatus] });
            prompt.success({ content: mode === "approve" ? "记忆已审核通过。" : "记忆已拒绝。" });
            onReviewed();
        },
    });
    // 提交期间禁止关闭，避免请求完成后操作已经卸载的页面。
    const close = () => {
        if (!reviewMutation.isPending) {
            onClose();
        }
    };
    const approving = mode === "approve";

    return (
        <GlobalDialog
            confirmLoading={reviewMutation.isPending}
            footer={
                <IdentityDialogFooter
                    onCancel={close}
                    onSubmit={() => form.submit()}
                    pending={reviewMutation.isPending}
                    submitLabel={approving ? "审核通过" : "拒绝"}
                    submitTheme={approving ? "primary" : "danger"}
                />
            }
            onClose={close}
            open
            title={approving ? "审核通过记忆" : "拒绝记忆"}
            width="min(680px, calc(100vw - 32px))"
        >
            <Form
                form={form}
                initialData={{
                    generalizedContent: approving ? (memory.generalizedContent ?? "") : "",
                    reason: "",
                    summary: approving ? (memory.summary ?? "") : "",
                }}
                labelAlign="top"
                layout="vertical"
                onSubmit={({ validateResult }) => {
                    if (validateResult !== true) {
                        return;
                    }

                    const values = form.getFieldsValue(true) as MemoryReviewFormValues;
                    const summary = values.summary ?? "";
                    const generalizedContent = values.generalizedContent ?? "";
                    const reason = values.reason ?? "";
                    const input: MemoryReviewInput = {};

                    if (summary.trim()) {
                        input.summary = summary.trim();
                    }
                    if (generalizedContent.trim()) {
                        input.generalizedContent = generalizedContent.trim();
                    }
                    if (reason.trim()) {
                        input.reason = reason.trim();
                    }

                    reviewMutation.mutate(input);
                }}
            >
                {approving ? (
                    <>
                        <Form.FormItem help="留空保留原摘要。" label="摘要" name="summary">
                            <Textarea autosize={{ maxRows: 4, minRows: 2 }} placeholder="留空保留原摘要" />
                        </Form.FormItem>
                        <Form.FormItem help="留空保留原泛化内容。" label="泛化内容" name="generalizedContent">
                            <Textarea autosize={{ maxRows: 10, minRows: 4 }} placeholder="留空保留原泛化内容" />
                        </Form.FormItem>
                    </>
                ) : null}
                <Form.FormItem
                    help={approving ? "可选，记录本次审核原因。" : "可选，留空则不附带拒绝原因。"}
                    label={approving ? "审核说明" : "拒绝原因"}
                    name="reason"
                >
                    <Textarea
                        autosize={{ maxRows: 6, minRows: 3 }}
                        placeholder={approving ? "填写审核说明" : "填写拒绝原因"}
                    />
                </Form.FormItem>
            </Form>
        </GlobalDialog>
    );
}
