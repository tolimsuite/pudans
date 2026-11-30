"use client";

import { useState } from "react";

import { Form, Input, RadioGroup, Select, Textarea } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { IdentityDialogFooter } from "@/modules/_workspace/_console/modules/identity/components/identity-dialog-footer";

import {
    type VoiceProfile,
    type VoiceProfileCreateInput,
    type VoiceProfileUpdateInput,
    createVoice,
    updateManagedVoice,
} from "../../composables/_dans";
import { voiceMetaText } from "../composables/_voice-meta";

type VoiceDialogProps = {
    onClose: () => void;
    onSaved: () => void;
    voice?: VoiceProfile;
};

type VoiceFormValues = {
    consentReference?: string;
    designPrompt?: string;
    gender?: string;
    kind?: string;
    language?: string;
    name?: string;
    sampleText?: string;
    sourceAssetId?: string;
    style?: string;
};

const KIND_OPTIONS = [
    { label: "克隆音色", value: "CLONED" },
    { label: "设计音色", value: "DESIGNED" },
];

const LANGUAGE_OPTIONS = [
    { label: "中文（普通话）", value: "zh-CN" },
    { label: "英语", value: "en-US" },
    { label: "粤语", value: "zh-HK" },
];

const GENDER_OPTIONS = [
    { label: "女声", value: "female" },
    { label: "男声", value: "male" },
    { label: "童声", value: "child" },
];

// 仅合并用户填写的元数据，保留编辑前已有的后端字段。
function metadataOf(values: VoiceFormValues, voice?: VoiceProfile): Record<string, unknown> | undefined {
    if (!voice && !values.style && !values.language && !values.gender && !values.sampleText) {
        return undefined;
    }
    const metadata: Record<string, unknown> = { ...(voice?.metadata ?? {}) };
    for (const key of ["style", "language", "gender", "sampleText"] as const) {
        const value = values[key]?.trim();
        if (value) {
            metadata[key] = value;
        }
    }

    return metadata;
}

// 新建与编辑复用同一表单，保持字段和校验一致。
export function VoiceDialog({ onClose, onSaved, voice }: VoiceDialogProps) {
    const prompt = useMessagePrompt();
    const [form] = Form.useForm();
    const [pending, setPending] = useState(false);
    const editing = Boolean(voice);

    // 创建与编辑共用校验，授权引用和设计描述缺失时先拦截。
    const submit = async (values: VoiceFormValues) => {
        const name = values.name?.trim();
        if (!name) {
            prompt.error({ content: "请输入音色名称。" });
            return;
        }
        const kind = values.kind ?? voice?.kind;
        if (!editing && kind === "CLONED" && !values.consentReference?.trim()) {
            prompt.error({ content: "克隆音色必须填写授权引用。" });
            return;
        }
        if (!editing && kind === "DESIGNED" && !values.designPrompt?.trim()) {
            prompt.error({ content: "设计音色必须填写音色描述。" });
            return;
        }

        const metadata = metadataOf(values, voice);
        setPending(true);
        try {
            if (voice) {
                const input: VoiceProfileUpdateInput = {
                    consentReference: values.consentReference?.trim() ?? "",
                    designPrompt: values.designPrompt?.trim() ?? "",
                    metadata,
                    name,
                };
                await updateManagedVoice(voice.id, input);
                prompt.success({ content: "音色已更新。" });
            } else {
                const input: VoiceProfileCreateInput = {
                    consentReference: values.consentReference?.trim() || undefined,
                    designPrompt: values.designPrompt?.trim() || undefined,
                    kind,
                    metadata,
                    name,
                    sourceAssetId: values.sourceAssetId?.trim() || undefined,
                };
                await createVoice(input);
                prompt.success({ content: "音色已创建。" });
            }
            onSaved();
            onClose();
        } catch (error) {
            prompt.error({
                content: consoleErrorMessage(error, editing ? "音色更新失败。" : "音色创建失败。"),
            });
        } finally {
            setPending(false);
        }
    };

    // 提交期间拒绝关闭，避免请求未完成时让用户误以为已保存。
    const close = () => {
        if (!pending) {
            onClose();
        }
    };

    return (
        <GlobalDialog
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
            title={editing ? "编辑音色" : "新建音色"}
            width={720}
        >
            <Form
                form={form}
                initialData={{
                    consentReference: voice?.consentReference ?? "",
                    designPrompt: voice?.designPrompt ?? "",
                    gender: voiceMetaText(voice, "gender") ?? "female",
                    kind: voice?.kind ?? "DESIGNED",
                    language: voiceMetaText(voice, "language") ?? "zh-CN",
                    name: voice?.name ?? "",
                    sampleText: voiceMetaText(voice, "sampleText") ?? "",
                    sourceAssetId: voice?.sourceAssetId ?? "",
                    style: voiceMetaText(voice, "style") ?? "",
                }}
                labelAlign="top"
                layout="vertical"
                onSubmit={({ validateResult }) => {
                    if (validateResult === true) {
                        void submit(form.getFieldsValue(true) as VoiceFormValues);
                    }
                }}
            >
                <div className="grid gap-x-4 md:grid-cols-2">
                    <Form.FormItem
                        label="音色名称"
                        name="name"
                        rules={[
                            { message: "请输入音色名称。", required: true, whitespace: true },
                            { message: "音色名称不能超过 255 个字符。", max: 255 },
                        ]}
                    >
                        <Input maxlength={255} placeholder="例如 清晨电台" />
                    </Form.FormItem>
                    <Form.FormItem label="音色类型" name="kind">
                        <RadioGroup options={KIND_OPTIONS} theme="button" variant="default-filled" />
                    </Form.FormItem>
                </div>

                <div className="grid gap-x-4 md:grid-cols-2">
                    <Form.FormItem label="语言" name="language">
                        <Select options={LANGUAGE_OPTIONS} />
                    </Form.FormItem>
                    <Form.FormItem label="声音特征" name="gender">
                        <Select options={GENDER_OPTIONS} />
                    </Form.FormItem>
                </div>

                <Form.FormItem label="风格描述" name="style">
                    <Input maxlength={120} placeholder="例如 温柔、清晰、略带笑意" />
                </Form.FormItem>

                <Form.FormItem
                    help="设计音色通过文字描述生成，克隆音色需要授权引用。"
                    label="音色设计描述"
                    name="designPrompt"
                >
                    <Textarea autosize={{ maxRows: 5, minRows: 3 }} placeholder="描述希望得到的音色特征和使用场景" />
                </Form.FormItem>

                <div className="grid gap-x-4 md:grid-cols-2">
                    <Form.FormItem label="授权引用" name="consentReference">
                        <Input maxlength={255} placeholder="克隆音色必填，例如 consent-linxiao-2026" />
                    </Form.FormItem>
                    <Form.FormItem label="音频样本资产" name="sourceAssetId">
                        <Input maxlength={128} placeholder="可选，填写音频资产 ID" />
                    </Form.FormItem>
                </div>

                <Form.FormItem label="试听文案" name="sampleText">
                    <Input maxlength={500} placeholder="用于试听时展示的示例文本" />
                </Form.FormItem>
            </Form>
        </GlobalDialog>
    );
}
