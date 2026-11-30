"use client";

import { NewLark } from "@icon-park/react";
import { ChevronRightIcon, LinkIcon } from "tdesign-icons-react";
import { Button, Card } from "tdesign-react";

import { GlobalDialog, useDesignTokens } from "@/components/ui";

import { WEBHOOK_DELIVERY_TYPE_OPTIONS, type WebhookDeliveryType } from "../composables/_webhooks";

type WebhookTypePickerProps = {
    onClose: () => void;
    onSelect: (deliveryType: WebhookDeliveryType) => void;
    open: boolean;
};

function DeliveryTypeIcon({ deliveryType }: { deliveryType: WebhookDeliveryType }) {
    return deliveryType === "FEISHU" ? <NewLark size={22} /> : <LinkIcon style={{ height: 22, width: 22 }} />;
}

export function WebhookTypePicker({ onClose, onSelect, open }: WebhookTypePickerProps) {
    const tokens = useDesignTokens();

    return (
        <GlobalDialog footer={false} onClose={onClose} open={open} title="新建 Webhook" width={560}>
            <div className="flex flex-col gap-3">
                {WEBHOOK_DELIVERY_TYPE_OPTIONS.map((option) => (
                    <Card bordered={false} key={option.value} size="small">
                        <div className="flex items-center gap-4">
                            <span
                                className="flex size-11 shrink-0 items-center justify-center rounded-xl"
                                style={{
                                    background: tokens.colorPrimaryBg,
                                    color: tokens.colorPrimary,
                                }}
                            >
                                <DeliveryTypeIcon deliveryType={option.value} />
                            </span>
                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                                <span className="font-medium text-[var(--td-text-color-primary)]">{option.label}</span>
                                <span className="text-xs text-[var(--td-text-color-secondary)]">
                                    {option.description}
                                </span>
                            </div>
                            <Button
                                onClick={() => onSelect(option.value)}
                                size="small"
                                suffix={<ChevronRightIcon />}
                                theme="primary"
                                variant="text"
                            >
                                选择
                            </Button>
                        </div>
                    </Card>
                ))}
            </div>
        </GlobalDialog>
    );
}
