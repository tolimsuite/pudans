import { useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { Button, Select, Textarea } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { reportWork } from "@/modules/_workspace/_index/composables/_work";

import { REPORT_REASON_OPTIONS } from "../composables/_work-detail";
import styles from "../styles/work-detail-view.module.css";

const DEFAULT_REPORT_REASON = REPORT_REASON_OPTIONS[0]?.value ?? "";

type ReportWorkDialogProps = {
    name: string;
    onClose: () => void;
    open: boolean;
};

export function ReportWorkDialog({ name, onClose, open }: ReportWorkDialogProps) {
    const prompt = useMessagePrompt();
    const [reason, setReason] = useState<string>(DEFAULT_REPORT_REASON);
    const [details, setDetails] = useState("");
    const resetForm = () => {
        setReason(DEFAULT_REPORT_REASON);
        setDetails("");
    };
    const reportMutation = useMutation({
        mutationFn: () => reportWork(name, reason, details),
        onError: (error) => prompt.error({ content: consoleErrorMessage(error, "举报提交失败，请稍后重试。") }),
        onSuccess: () => {
            prompt.success("举报已提交，我们会尽快处理。");
            resetForm();
            onClose();
        },
    });

    const handleClose = () => {
        if (reportMutation.isPending) {
            return;
        }
        resetForm();
        onClose();
    };

    return (
        <GlobalDialog
            confirmLoading={reportMutation.isPending}
            footer={
                <div className={styles.dialogFooter}>
                    <Button disabled={reportMutation.isPending} onClick={handleClose} variant="outline">
                        取消
                    </Button>
                    <Button
                        disabled={!reason || reportMutation.isPending}
                        loading={reportMutation.isPending}
                        onClick={() => reportMutation.mutate()}
                        theme="danger"
                    >
                        提交举报
                    </Button>
                </div>
            }
            onClose={handleClose}
            open={open}
            title="举报作品"
        >
            <div className={styles.dialogBody}>
                <label className={styles.dialogField}>
                    <span className={styles.dialogLabel}>举报原因</span>
                    <Select
                        className={styles.dialogControl}
                        disabled={reportMutation.isPending}
                        onChange={(value) => setReason(String(value))}
                        options={REPORT_REASON_OPTIONS.map((option) => ({
                            label: option.label,
                            value: option.value,
                        }))}
                        value={reason}
                    />
                </label>
                <label className={styles.dialogField}>
                    <span className={styles.dialogLabel}>补充说明（可选）</span>
                    <Textarea
                        className={styles.dialogControl}
                        disabled={reportMutation.isPending}
                        maxlength={500}
                        onChange={(value) => setDetails(value)}
                        placeholder="补充违规内容或相关说明"
                        value={details}
                    />
                </label>
            </div>
        </GlobalDialog>
    );
}
