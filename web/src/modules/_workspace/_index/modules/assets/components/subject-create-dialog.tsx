"use client";

import { useMemo, useState } from "react";

import { CloseIcon, ImageAddIcon } from "tdesign-icons-react";
import { Button, Form, Input, RadioGroup, Textarea, Upload } from "tdesign-react";

import { GlobalDialog } from "@/components/ui";

import { type WorkspaceSubject, subjectKindLabel } from "../composables/_library-data";
import styles from "../styles/assets-view.module.css";

type SubjectCreateInput = {
    description: string;
    kind: string;
    name: string;
    referenceImages: string[];
};

type SubjectCreateDialogProps = {
    onClose: () => void;
    onSubmit: (input: SubjectCreateInput) => Promise<boolean>;
    subject?: WorkspaceSubject;
};

type SubjectFormValues = {
    description?: string;
    kind?: string;
    name?: string;
};

const MAX_REFERENCE_IMAGES = 4;
const SUBJECT_KINDS = ["character", "product", "scene", "style"] as const;

export function SubjectCreateDialog({ onClose, onSubmit, subject }: SubjectCreateDialogProps) {
    const [form] = Form.useForm();
    const editing = Boolean(subject);
    const [referenceImages, setReferenceImages] = useState<string[]>(() => referenceImagesOf(subject));
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [reading, setReading] = useState(false);
    const [pending, setPending] = useState(false);
    const initialData = useMemo<SubjectFormValues>(
        () => ({
            description: subject?.description ?? "",
            kind: subject?.kind ?? SUBJECT_KINDS[0],
            name: subject?.name ?? "",
        }),
        [subject],
    );
    const kindOptions = useMemo(() => {
        const current = subject?.kind;
        const values =
            current && !SUBJECT_KINDS.includes(current as (typeof SUBJECT_KINDS)[number])
                ? [...SUBJECT_KINDS, current]
                : [...SUBJECT_KINDS];

        return values.map((value) => ({ label: subjectKindLabel(value), value }));
    }, [subject]);

    const handleFiles = async (files: File[]) => {
        if (files.length === 0) {
            return;
        }

        const available = MAX_REFERENCE_IMAGES - referenceImages.length;
        const images = files.filter((file) => file.type.startsWith("image/")).slice(0, available);

        setNotice(files.length > images.length ? `最多保留 ${MAX_REFERENCE_IMAGES} 张参考图，已忽略多余文件。` : null);

        if (images.length === 0) {
            setError("请选择图片文件。");
            return;
        }

        setReading(true);
        setError(null);

        try {
            const urls = await Promise.all(images.map(readImageAsDataUrl));

            setReferenceImages((current) => [...current, ...urls].slice(0, MAX_REFERENCE_IMAGES));
        } catch {
            setError("读取参考图失败，请重新选择。");
        } finally {
            setReading(false);
        }
    };

    const handleSubmit = async (values: SubjectFormValues) => {
        const nextName = values.name?.trim() ?? "";

        if (!nextName) {
            setError("请填写主体名称。");
            return;
        }
        if (!editing && referenceImages.length === 0) {
            setError("请至少上传 1 张参考图。");
            return;
        }

        setPending(true);
        setError(null);
        const saved = await onSubmit({
            description: values.description?.trim() ?? "",
            kind: values.kind?.trim() || subject?.kind || SUBJECT_KINDS[0],
            name: nextName,
            referenceImages,
        });
        setPending(false);

        if (saved) {
            onClose();
        }
    };

    return (
        <GlobalDialog
            confirmLoading={pending || reading}
            confirmText={editing ? "保存" : "创建主体"}
            onClose={onClose}
            onConfirm={() => form.submit()}
            open
            title={editing ? "编辑主体" : "新建主体"}
            width={680}
        >
            <Form
                form={form}
                initialData={initialData}
                labelAlign="top"
                layout="vertical"
                onSubmit={({ validateResult }) => {
                    if (validateResult === true) {
                        void handleSubmit(form.getFieldsValue(true) as SubjectFormValues);
                    }
                }}
                scrollToFirstError="auto"
            >
                <Form.FormItem label="参考图">
                    <div className={styles.referenceGrid}>
                        {referenceImages.map((image, index) => (
                            <div
                                className={styles.referenceThumb}
                                key={`${image.slice(0, 48)}-${index}`}
                                style={{ backgroundImage: `url(${image})` }}
                            >
                                <Button
                                    aria-label={`移除第 ${index + 1} 张参考图`}
                                    className={styles.referenceRemove}
                                    icon={<CloseIcon />}
                                    onClick={() =>
                                        setReferenceImages((current) =>
                                            current.filter((_, itemIndex) => itemIndex !== index),
                                        )
                                    }
                                    shape="circle"
                                    size="small"
                                    theme="danger"
                                    variant="base"
                                />
                            </div>
                        ))}
                    </div>
                    {referenceImages.length < MAX_REFERENCE_IMAGES ? (
                        <Upload
                            accept="image/*"
                            autoUpload={false}
                            disabled={reading}
                            multiple
                            onSelectChange={(files) => void handleFiles(files)}
                            theme="custom"
                        >
                            <Button disabled={reading} icon={<ImageAddIcon />} variant="outline">
                                {reading ? "读取中" : "上传参考图"}
                            </Button>
                        </Upload>
                    ) : null}
                    <p className={styles.formHint}>
                        支持 1–4 张图片，第一张会作为主体头像。{editing ? "编辑时可保留原有参考图。" : ""}
                    </p>
                    {notice ? <p className={styles.formNotice}>{notice}</p> : null}
                </Form.FormItem>
                <Form.FormItem label="主体名称" name="name" rules={[{ message: "请填写主体名称。", required: true }]}>
                    <Input maxlength={40} placeholder="例如：林晓 · 品牌主理人" />
                </Form.FormItem>
                <Form.FormItem label="主体类型" name="kind" rules={[{ message: "请选择主体类型。", required: true }]}>
                    <RadioGroup options={kindOptions} theme="button" variant="default-filled" />
                </Form.FormItem>
                <Form.FormItem label="描述" name="description">
                    <Textarea
                        autosize={{ maxRows: 6, minRows: 3 }}
                        maxlength={300}
                        placeholder="描述主体的外形、风格或使用场景。"
                    />
                </Form.FormItem>
                {error ? <p className={styles.formError}>{error}</p> : null}
            </Form>
        </GlobalDialog>
    );
}

function referenceImagesOf(subject?: WorkspaceSubject): string[] {
    const images = subject?.metadata?.referenceImages;

    if (Array.isArray(images)) {
        return images.filter((image): image is string => typeof image === "string" && image.trim().length > 0);
    }

    const avatarUrl = subject?.metadata?.avatarUrl;

    return typeof avatarUrl === "string" && avatarUrl.trim() ? [avatarUrl] : [];
}

function readImageAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.addEventListener("load", () => {
            if (typeof reader.result === "string") {
                resolve(reader.result);
                return;
            }

            reject(new Error("参考图读取结果无效。"));
        });
        reader.addEventListener("error", () => reject(reader.error ?? new Error("参考图读取失败。")));
        reader.readAsDataURL(file);
    });
}
