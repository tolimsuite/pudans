export type WebhookDeliveryType = "FEISHU" | "GENERIC";

const FEISHU_BOT_PATH_PREFIX = "/open-apis/bot/v2/hook/";

const FEISHU_BOT_HOST = "open.feishu.cn";
const WEBHOOK_URL_MASK = "********";
const WEBHOOK_TOKEN_SEGMENT_MASK = "****";
const WEBHOOK_TOKEN_HEAD_LENGTH = 8;
const WEBHOOK_TOKEN_TAIL_LENGTH = 6;

type WebhookDeliveryTypeOption = {
    description: string;
    label: string;
    value: WebhookDeliveryType;
};

export const WEBHOOK_DELIVERY_TYPE_OPTIONS: WebhookDeliveryTypeOption[] = [
    {
        description: "向自建服务发送 Pudans 标准事件 JSON，可配置签名密钥与投递策略。",
        label: "通用 Webhook",
        value: "GENERIC",
    },
    {
        description: "通过飞书群自定义机器人的 Webhook 发送文本消息，支持飞书签名校验。",
        label: "飞书 Webhook",
        value: "FEISHU",
    },
];

const DELIVERY_TYPE_LABELS: Record<WebhookDeliveryType, string> = {
    FEISHU: "飞书 Webhook",
    GENERIC: "通用 Webhook",
};

// 识别飞书群自定义机器人地址，旧记录缺少类型时也能正确归类。
export function isFeishuWebhookUrl(value: unknown): boolean {
    if (typeof value !== "string" || !value.trim()) {
        return false;
    }

    try {
        const url = new URL(value.trim());

        if (url.protocol !== "https:" || url.hostname !== FEISHU_BOT_HOST || url.port) {
            return false;
        }
        if (url.search || url.hash || !url.pathname.startsWith(FEISHU_BOT_PATH_PREFIX)) {
            return false;
        }

        const token = url.pathname.slice(FEISHU_BOT_PATH_PREFIX.length);

        return Boolean(token) && !token.includes("/") && !/\s/.test(token);
    } catch {
        return false;
    }
}

export function webhookDeliveryTypeOf(value?: string, url?: string): WebhookDeliveryType {
    if (isFeishuWebhookUrl(url)) {
        return "FEISHU";
    }

    return value?.trim().toUpperCase() === "FEISHU" ? "FEISHU" : "GENERIC";
}

export function webhookDeliveryTypeLabel(value?: string, url?: string): string {
    if (isFeishuWebhookUrl(url)) {
        return DELIVERY_TYPE_LABELS.FEISHU;
    }

    const normalized = value?.trim().toUpperCase();

    if (!normalized) {
        return DELIVERY_TYPE_LABELS.GENERIC;
    }

    return DELIVERY_TYPE_LABELS[normalized as WebhookDeliveryType] ?? value?.trim() ?? normalized;
}

function maskWebhookToken(token: string): string {
    const segments = token.split("-");

    if (segments.length >= 3) {
        return [
            segments[0],
            ...segments.slice(1, -1).map(() => WEBHOOK_TOKEN_SEGMENT_MASK),
            segments[segments.length - 1],
        ].join("-");
    }

    if (token.length <= WEBHOOK_TOKEN_HEAD_LENGTH + WEBHOOK_TOKEN_TAIL_LENGTH) {
        return WEBHOOK_URL_MASK;
    }

    return `${token.slice(0, WEBHOOK_TOKEN_HEAD_LENGTH)}${WEBHOOK_URL_MASK}${token.slice(-WEBHOOK_TOKEN_TAIL_LENGTH)}`;
}

// 保留来源和固定路径，令牌只显示首尾。
export function maskWebhookUrl(value?: string): string {
    if (!value?.trim()) {
        return "";
    }

    try {
        const url = new URL(value.trim());

        if (url.protocol !== "https:" && url.protocol !== "http:") {
            return WEBHOOK_URL_MASK;
        }

        if (url.pathname.startsWith(FEISHU_BOT_PATH_PREFIX)) {
            const token = url.pathname.slice(FEISHU_BOT_PATH_PREFIX.length);

            return `${url.origin}${FEISHU_BOT_PATH_PREFIX}${maskWebhookToken(token)}`;
        }

        return `${url.origin}/${WEBHOOK_URL_MASK}`;
    } catch {
        return WEBHOOK_URL_MASK;
    }
}
