package cn.tolim.pudans.contract.webhook;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

class WebhookTest {

    // 未配置投递类型时按通用 Webhook 处理。
    @Test
    void defaultsToGenericDeliveryType() {
        var webhook = new Webhook();
        assertThat(webhook.deliveryType()).isEqualTo(Webhook.DELIVERY_TYPE_GENERIC);

        webhook.getSpec().setDeliveryType(null);
        assertThat(webhook.deliveryType()).isEqualTo(Webhook.DELIVERY_TYPE_GENERIC);

        webhook.getSpec().setDeliveryType(" ");
        assertThat(webhook.deliveryType()).isEqualTo(Webhook.DELIVERY_TYPE_GENERIC);
    }

    // 投递类型忽略大小写并统一为大写。
    @Test
    void normalizesKnownDeliveryTypes() {
        var webhook = new Webhook();
        webhook.getSpec().setDeliveryType(" feishu ");
        assertThat(webhook.deliveryType()).isEqualTo(Webhook.DELIVERY_TYPE_FEISHU);

        webhook.getSpec().setDeliveryType("generic");
        assertThat(webhook.deliveryType()).isEqualTo(Webhook.DELIVERY_TYPE_GENERIC);
    }

    // 旧记录缺少投递类型时按飞书机器人地址识别。
    @Test
    void infersFeishuDeliveryTypeFromLegacyUrl() {
        var webhook = new Webhook();
        webhook.getSpec().setUrl("https://open.feishu.cn/open-apis/bot/v2/hook/demo-token");
        webhook.getSpec().setDeliveryType(null);

        assertThat(webhook.deliveryType()).isEqualTo(Webhook.DELIVERY_TYPE_FEISHU);
    }

    // 历史默认的通用值不能覆盖飞书机器人地址。
    @Test
    void infersFeishuDeliveryTypeFromDefaultGenericValue() {
        var webhook = new Webhook();
        webhook.getSpec().setUrl("https://open.feishu.cn/open-apis/bot/v2/hook/demo-token");

        assertThat(webhook.getSpec().getDeliveryType()).isEqualTo(Webhook.DELIVERY_TYPE_GENERIC);
        assertThat(webhook.deliveryType()).isEqualTo(Webhook.DELIVERY_TYPE_FEISHU);
    }

    // 普通地址不能误判为飞书机器人。
    @Test
    void keepsGenericDeliveryTypeForNonFeishuUrl() {
        var webhook = new Webhook();
        webhook.getSpec().setUrl("https://example.com/hook");

        assertThat(webhook.deliveryType()).isEqualTo(Webhook.DELIVERY_TYPE_GENERIC);
    }

    // 未知投递类型必须显式失败，不能静默回退。
    @Test
    void rejectsUnknownDeliveryType() {
        var webhook = new Webhook();
        webhook.getSpec().setDeliveryType("DINGTALK");

        assertThatThrownBy(webhook::deliveryType)
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("DINGTALK");
    }
}
