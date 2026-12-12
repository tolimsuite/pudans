"use client";

import type { ReactNode } from "react";

import { Alert, Button, Form, Select } from "tdesign-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";

type ExploreCategoryOption = {
    label: string;
    value: string;
};

type ExploreCategoryFieldProps = {
    emptyContent?: ReactNode;
    error?: unknown;
    help?: string;
    label: string;
    loading: boolean;
    loadingText?: string;
    name?: string;
    onRetry: () => void;
    options: ExploreCategoryOption[];
    placeholder: string;
};

// 分类接口失败时仍允许留空保存，避免目录故障阻塞内容编辑。
export function ExploreCategoryField({
    emptyContent,
    error,
    help,
    label,
    loading,
    loadingText,
    name = "categoryKey",
    onRetry,
    options,
    placeholder,
}: ExploreCategoryFieldProps) {
    return (
        <>
            <Form.FormItem help={help} label={label} name={name}>
                <Select clearable filterable loading={loading} options={options} placeholder={placeholder} />
            </Form.FormItem>
            {loading && loadingText ? (
                <p className="mb-4 text-xs leading-5 text-[var(--td-text-color-secondary)]">{loadingText}</p>
            ) : null}
            {error ? (
                <Alert
                    className="mb-4"
                    message={`分类加载失败：${consoleErrorMessage(error)}。仍可不选分类继续。`}
                    operation={
                        <Button onClick={onRetry} size="small" variant="text">
                            重试
                        </Button>
                    }
                    theme="error"
                />
            ) : null}
            {!loading && !error && options.length === 0 && emptyContent ? emptyContent : null}
        </>
    );
}
