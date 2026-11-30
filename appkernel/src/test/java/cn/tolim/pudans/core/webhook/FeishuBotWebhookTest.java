package cn.tolim.pudans.core.webhook;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import cn.tolim.pudans.infra.contract.utils.JsonUtils;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;

class FeishuBotWebhookTest {

    private static final String BOT_URL =
            "https://open.feishu.cn/open-apis/bot/v2/hook/demo-token";

    // 接受飞书群自定义机器人的标准地址。
    @Test
    void acceptsFeishuBotUrl() {
        assertThat(FeishuBotWebhook.botUrl(" " + BOT_URL + " ")).isEqualTo(BOT_URL);
    }

    // 拒绝非 HTTPS、错误主机、错误路径、空令牌和额外路径。
    @Test
    void rejectsInvalidFeishuBotUrl() {
        assertThatThrownBy(() -> FeishuBotWebhook.botUrl(
                        "http://open.feishu.cn/open-apis/bot/v2/hook/demo-token"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("HTTPS");
        assertThatThrownBy(() -> FeishuBotWebhook.botUrl(
                        "https://example.com/open-apis/bot/v2/hook/demo-token"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("open.feishu.cn");
        assertThatThrownBy(() -> FeishuBotWebhook.botUrl(
                        "https://open.feishu.cn/open-apis/bot/v2/other/demo-token"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("/open-apis/bot/v2/hook/");
        assertThatThrownBy(() -> FeishuBotWebhook.botUrl(
                        "https://open.feishu.cn/open-apis/bot/v2/hook/"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("令牌");
        assertThatThrownBy(() -> FeishuBotWebhook.botUrl(
                        "https://open.feishu.cn/open-apis/bot/v2/hook/demo-token/extra"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("令牌");
        assertThatThrownBy(() -> FeishuBotWebhook.botUrl(
                        "https://open.feishu.cn/open-apis/bot/v2/hook/demo-token?debug=1"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> FeishuBotWebhook.botUrl(
                        "https://user@open.feishu.cn/open-apis/bot/v2/hook/demo-token"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // 未配置密钥时只发送文本消息，不附加签名。
    @Test
    void buildsUnsignedTextPayload() {
        var event = new WebhookEvent(
                "evt-1", "user.created", Instant.parse("2026-11-27T10:15:30Z"), null, Map.of("username", "alice"));

        var body = JsonUtils.jsonToObject(
                FeishuBotWebhook.payload(event, "", "1599360473"), Map.class);

        assertThat(body).containsEntry("msg_type", "text").doesNotContainKeys("timestamp", "sign");
        var content = (Map<?, ?>) body.get("content");
        assertThat((String) content.get("text"))
                .contains("user.created")
                .contains("evt-1")
                .contains("2026-11-27T10:15:30Z")
                .contains("alice");
    }

    // 配置密钥时按飞书规则附加时间戳和 Base64 签名。
    @Test
    void buildsSignedTextPayload() {
        var event = new WebhookEvent("evt-1", "user.created", Instant.parse("2026-11-27T10:15:30Z"), null, Map.of());

        var body = JsonUtils.jsonToObject(
                FeishuBotWebhook.payload(event, "test-secret", "1599360473"), Map.class);

        assertThat(body).containsEntry("timestamp", "1599360473");
        assertThat(body).containsEntry("sign", "wSds2BzzFIIGf/WrhUO+NI1q/9j+FRJd3JNHKAq0NZY=");
    }

    // 解析并保留飞书返回的真实业务码和消息。
    @Test
    void parsesFeishuResponse() {
        var success = FeishuBotWebhook.parse("{\"code\":0,\"msg\":\"success\"}");
        assertThat(success.success()).isTrue();
        assertThat(success.code()).isZero();
        assertThat(success.message()).isEqualTo("success");

        var failure = FeishuBotWebhook.parse("{\"code\":9499,\"msg\":\"bad request\"}");
        assertThat(failure.success()).isFalse();
        assertThat(failure.code()).isEqualTo(9499L);
        assertThat(failure.message()).isEqualTo("bad request");

        var missingCode = FeishuBotWebhook.parse("{\"msg\":\"success\"}");
        assertThat(missingCode.success()).isFalse();
        assertThat(missingCode.code()).isNull();
    }

    // 空响应和非法 JSON 必须作为无法识别的飞书响应处理。
    @Test
    void rejectsMalformedFeishuResponse() {
        assertThatThrownBy(() -> FeishuBotWebhook.parse(""))
                .isInstanceOf(FeishuBotWebhook.ResponseException.class);
        assertThatThrownBy(() -> FeishuBotWebhook.parse("<html>error</html>"))
                .isInstanceOf(FeishuBotWebhook.ResponseException.class);
    }

    // 只有响应 JSON 的 code 为零才算成功。
    @Test
    void acceptsSuccessfulFeishuResponse() {
        FeishuBotWebhook.requireSuccess("{\"code\":0,\"msg\":\"success\"}");
    }

    // 业务失败、缺少 code 和无法解析的响应都要按投递失败处理。
    @Test
    void rejectsFailedFeishuResponse() {
        assertThatThrownBy(() -> FeishuBotWebhook.requireSuccess("{\"code\":9499,\"msg\":\"bad request\"}"))
                .isInstanceOf(FeishuBotWebhook.ResponseException.class)
                .hasMessageContaining("9499")
                .hasMessageContaining("bad request");
        assertThatThrownBy(() -> FeishuBotWebhook.requireSuccess("{\"msg\":\"success\"}"))
                .isInstanceOf(FeishuBotWebhook.ResponseException.class);
        assertThatThrownBy(() -> FeishuBotWebhook.requireSuccess("<html>error</html>"))
                .isInstanceOf(FeishuBotWebhook.ResponseException.class);
        assertThatThrownBy(() -> FeishuBotWebhook.requireSuccess(""))
                .isInstanceOf(FeishuBotWebhook.ResponseException.class);
    }
}
