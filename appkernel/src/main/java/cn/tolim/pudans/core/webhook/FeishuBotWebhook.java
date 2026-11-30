package cn.tolim.pudans.core.webhook;

import cn.tolim.pudans.contract.webhook.Webhook;
import cn.tolim.pudans.infra.contract.utils.JsonParseException;
import cn.tolim.pudans.infra.contract.utils.JsonUtils;
import cn.tolim.pudans.infra.utils.Digests;
import com.fasterxml.jackson.core.type.TypeReference;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.util.StringUtils;

// 封装飞书群自定义机器人的地址、消息载荷与响应判定。
final class FeishuBotWebhook {

    private static final int HTTPS_PORT = 443;

    private static final int SUCCESS_CODE = 0;

    private static final String SIGNATURE_SEPARATOR = "\n";

    private static final String MESSAGE_TYPE_TEXT = "text";

    private FeishuBotWebhook() {}

    // 校验并返回标准飞书机器人地址，禁止自定义端口、查询参数和额外路径。
    static String botUrl(String url) {
        if (!StringUtils.hasText(url)) {
            throw new IllegalArgumentException("飞书机器人地址不能为空。");
        }
        URI uri;
        try {
            uri = new URI(url.trim());
        } catch (URISyntaxException error) {
            throw new IllegalArgumentException("飞书机器人地址不是有效的 URL。", error);
        }
        if (!"https".equalsIgnoreCase(uri.getScheme())) {
            throw new IllegalArgumentException("飞书机器人地址必须使用 HTTPS。");
        }
        if (!Webhook.FEISHU_BOT_HOST.equalsIgnoreCase(uri.getHost())) {
            throw new IllegalArgumentException("飞书机器人地址必须指向 open.feishu.cn。");
        }
        if (uri.getUserInfo() != null
                || (uri.getPort() != -1 && uri.getPort() != HTTPS_PORT)
                || uri.getRawQuery() != null
                || uri.getRawFragment() != null) {
            throw new IllegalArgumentException("飞书机器人地址格式不正确。");
        }
        var path = uri.getPath();
        if (path == null || !path.startsWith(Webhook.FEISHU_BOT_PATH_PREFIX)) {
            throw new IllegalArgumentException("飞书机器人地址必须使用 /open-apis/bot/v2/hook/ 路径。");
        }
        var token = path.substring(Webhook.FEISHU_BOT_PATH_PREFIX.length());
        if (!StringUtils.hasText(token)) {
            throw new IllegalArgumentException("飞书机器人地址缺少机器人令牌。");
        }
        if (token.indexOf('/') >= 0 || token.chars().anyMatch(Character::isWhitespace)) {
            throw new IllegalArgumentException("飞书机器人地址的令牌格式不正确。");
        }
        return uri.toString();
    }

    // 把事件转换为飞书文本消息，配置密钥时附加时间戳与签名。
    static String payload(WebhookEvent event, String secret, String timestamp) {
        return textPayload(text(event), secret, timestamp);
    }

    // 组装带可选飞书签名的文本消息载荷。
    private static String textPayload(String text, String secret, String timestamp) {
        var payload = new LinkedHashMap<String, Object>();
        if (StringUtils.hasText(secret)) {
            payload.put("timestamp", timestamp);
            payload.put(
                    "sign",
                    Digests.hmacSha256Base64(timestamp + SIGNATURE_SEPARATOR + secret, ""));
        }
        payload.put("msg_type", MESSAGE_TYPE_TEXT);
        payload.put("content", Map.of("text", text));
        return JsonUtils.objectToJson(payload);
    }

    // 解析飞书响应中的业务码和消息，保留原始结果供调用方判定。
    static Response parse(String responseBody) {
        if (!StringUtils.hasText(responseBody)) {
            throw new ResponseException("飞书机器人响应为空。");
        }
        Map<String, Object> response;
        try {
            response = JsonUtils.jsonToObject(
                    responseBody, new TypeReference<Map<String, Object>>() {});
        } catch (JsonParseException error) {
            throw new ResponseException("无法解析飞书机器人响应。", error);
        }
        var codeValue = response == null ? null : response.get("code");
        var messageValue = response == null ? null : response.get("msg");
        return new Response(
                codeValue instanceof Number number ? number.longValue() : null,
                messageValue == null ? null : String.valueOf(messageValue));
    }

    // 飞书返回 HTTP 200 也可能表示业务失败，必须检查 code。
    static void requireSuccess(String responseBody) {
        var response = parse(responseBody);
        if (response.success()) {
            return;
        }
        var detail = StringUtils.hasText(response.message()) ? "：" + response.message() : "。";
        throw new ResponseException(
                "飞书机器人返回失败 [code="
                        + (response.code() == null ? "缺失" : response.code()) + "]"
                        + detail);
    }

    // 组装群消息正文，保留事件编号、发生时间与业务数据。
    private static String text(WebhookEvent event) {
        var data = event.data() == null ? Map.of() : event.data();
        return "【Pudans】" + event.type() + "\n"
                + "时间：" + event.occurredAt() + "\n"
                + "编号：" + event.id() + "\n"
                + "数据：" + JsonUtils.objectToJson(data);
    }

    // 表示飞书业务失败，HTTP 状态仍按成功响应处理。
    static final class ResponseException extends RuntimeException {

        ResponseException(String message) {
            super(message);
        }

        ResponseException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    // 保存飞书返回的业务码和消息。
    record Response(Long code, String message) {

        boolean success() {
            return code != null && code == SUCCESS_CODE;
        }
    }
}
