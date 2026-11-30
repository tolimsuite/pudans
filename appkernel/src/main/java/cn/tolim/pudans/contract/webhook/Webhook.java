package cn.tolim.pudans.contract.webhook;

import cn.tolim.pudans.extension.contract.AbstractExtension;
import cn.tolim.pudans.extension.contract.GVK;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.ToString;
import org.springframework.util.StringUtils;

@Data
@EqualsAndHashCode(callSuper = true)
@ToString(callSuper = true)
@GVK(
        group = Webhook.GROUP,
        version = Webhook.VERSION,
        kind = Webhook.KIND,
        plural = "webhooks",
        singular = "webhook")
public class Webhook extends AbstractExtension {

    public static final String GROUP = "pudans.tolim.cn";
    public static final String VERSION = "v1alpha1";
    public static final String KIND = "Webhook";

    public static final String EVENT_ALL = "*";

    public static final String DELIVERY_TYPE_GENERIC = "GENERIC";

    public static final String DELIVERY_TYPE_FEISHU = "FEISHU";

    public static final String FEISHU_BOT_HOST = "open.feishu.cn";

    public static final String FEISHU_BOT_PATH_PREFIX = "/open-apis/bot/v2/hook/";

    private static final String FEISHU_BOT_URL_PREFIX =
            "https://" + FEISHU_BOT_HOST + FEISHU_BOT_PATH_PREFIX;

    public static final Map<String, String> LEGACY_EVENT_ALIASES = Map.of(
            "temprole.applied", "tempRole.applied",
            "temprole.granted", "tempRole.granted",
            "temprole.revoked", "tempRole.revoked",
            "temprole.expired", "tempRole.expired");

    @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    private Spec spec = new Spec();

    // 判断钩子是否订阅该事件，兼容旧事件名。
    public boolean subscribes(String eventType) {
        var events = spec.getEvents();
        if (events == null || events.isEmpty()) {
            return false;
        }
        if (events.contains(EVENT_ALL) || events.contains(eventType)) {
            return true;
        }
        var legacyType = LEGACY_EVENT_ALIASES.get(eventType);
        return legacyType != null && events.contains(legacyType);
    }

    // 解析投递类型，旧记录缺少类型时按飞书机器人地址识别。
    public String deliveryType() {
        var value = spec == null ? null : spec.getDeliveryType();
        var normalized = StringUtils.hasText(value) ? value.trim().toUpperCase(Locale.ROOT) : null;
        if (normalized != null
                && !DELIVERY_TYPE_GENERIC.equals(normalized)
                && !DELIVERY_TYPE_FEISHU.equals(normalized)) {
            throw new IllegalArgumentException("不支持的 Webhook 投递类型 [" + value.trim() + "]。");
        }
        if (DELIVERY_TYPE_FEISHU.equals(normalized)
                || isFeishuBotUrl(spec == null ? null : spec.getUrl())) {
            return DELIVERY_TYPE_FEISHU;
        }
        return DELIVERY_TYPE_GENERIC;
    }

    // 只按固定前缀识别旧记录，严格校验仍由投递层完成。
    private static boolean isFeishuBotUrl(String url) {
        return StringUtils.hasText(url)
                && url.trim().toLowerCase(Locale.ROOT).startsWith(FEISHU_BOT_URL_PREFIX);
    }

    @Data
    public static class Spec {

        @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
        private String url;

        @Schema(description = "投递类型：GENERIC 或 FEISHU")
        private String deliveryType = DELIVERY_TYPE_GENERIC;

        @Schema(accessMode = Schema.AccessMode.WRITE_ONLY)
        private String secret;

        private List<String> events = new ArrayList<>();

        private String description;

        private boolean enabled = true;

        private int maxAttempts = 3;

        private long timeoutMillis = 5000L;

        private Map<String, String> headers = new LinkedHashMap<>();

        private String lastDeliveryStatus;

        private Instant lastDeliveredAt;

        private int failureCount;
    }
}
