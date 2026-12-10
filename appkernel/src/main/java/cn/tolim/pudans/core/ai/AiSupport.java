package cn.tolim.pudans.core.ai;

import cn.tolim.pudans.contract.ai.AiModel;
import cn.tolim.pudans.infra.exception.ApiException;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.util.StringUtils;

public enum AiSupport {
    ;

    public static final String ACTIVE = "active";

    public static final String DISABLED = "disabled";

    public static final String CATALOG_AVAILABLE = "AVAILABLE";

    public static final String RETIRED = "retired";

    public static final String UNAVAILABLE = "unavailable";

    public static final String RELEASED = "released";

    public static final String SETTLED = "settled";

    public static final String RESERVED = "reserved";

    public static final Set<String> CAPABILITIES = Set.of(
            "chat",
            "image",
            "video",
            "audio",
            "embedding",
            "rerank",
            "3d",
            "transcription",
            "memory_extraction");

    public static final Duration FIVE_HOUR_WINDOW = Duration.ofHours(5);

    public static final Duration WEEKLY_WINDOW = Duration.ofDays(7);

    public record CatalogMetadata(
            String status,
            String provider,
            String source,
            String adaptationStatus,
            Boolean enabled,
            Instant verifiedAt) {}

    public static String requiredText(String value, String code, String message) {
        if (!StringUtils.hasText(value)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, code, message);
        }
        return value.trim();
    }

    public static String normalizeStatus(String value, String defaultStatus) {
        var status = StringUtils.hasText(value) ? value.trim().toLowerCase() : defaultStatus;
        if (status.length() > 32) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "ai-status-invalid",
                    "AI 配置状态长度不能超过 32 个字符。");
        }
        return status;
    }

    public static String normalizeEnabledStatus(String value, String defaultStatus) {
        var status = StringUtils.hasText(value)
                ? value.trim().toLowerCase(Locale.ROOT)
                : defaultStatus;
        if (!ACTIVE.equals(status) && !DISABLED.equals(status)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "ai-quota-status-invalid",
                    "配额状态必须为 active 或 disabled。");
        }
        return status;
    }

    public static String normalizeCapability(String value) {
        var capability = requiredText(
                        value, "ai-model-capability-invalid", "模型能力不能为空。")
                .toLowerCase();
        if (!CAPABILITIES.contains(capability)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "ai-model-capability-invalid",
                    "不支持的模型能力。");
        }
        return capability;
    }

    // 只有未设置状态元数据的模型才可出现在目录。
    public static boolean catalogAvailable(AiModel model) {
        return catalogAvailable(model.capabilities());
    }

    public static boolean catalogAvailable(Map<String, Object> capabilities) {
        return catalogMetadata(capabilities).status() == null;
    }

    // 供应商目录状态以未公开或已淘汰优先，避免手工改库绕过能力限制。
    public static String catalogStatus(Map<?, ?> catalog) {
        if (catalog == null || catalog.isEmpty()) {
            return null;
        }
        if (Boolean.TRUE.equals(catalog.get("retired"))) {
            return RETIRED;
        }
        var adaptationStatus = optionalText(catalog.get("adaptationStatus"));
        if (adaptationStatus != null
                && !CATALOG_AVAILABLE.equalsIgnoreCase(adaptationStatus)) {
            return adaptationStatus.toLowerCase(Locale.ROOT);
        }
        return Boolean.FALSE.equals(catalog.get("enabled")) ? UNAVAILABLE : null;
    }

    // 多能力模型取最严重状态，任一能力下线就视为整体不可用。
    public static CatalogMetadata catalogMetadata(Map<String, Object> capabilities) {
        if (capabilities == null || capabilities.isEmpty()) {
            return new CatalogMetadata(null, null, null, null, null, null);
        }
        String status = null;
        String provider = null;
        String source = null;
        String adaptationStatus = null;
        Boolean enabled = null;
        Instant verifiedAt = null;
        for (var value : capabilities.values()) {
            if (!(value instanceof Map<?, ?> details)) {
                continue;
            }
            var catalog = details.get("catalog");
            var catalogValues = catalog instanceof Map<?, ?> values ? values : Map.of();
            var capabilityStatus = catalogStatus(catalogValues);
            if (capabilityStatus != null
                    && (status == null
                            || catalogStatusRank(capabilityStatus) < catalogStatusRank(status))) {
                status = capabilityStatus;
            }
            if (provider == null) {
                provider = optionalText(catalogValues.get("provider"));
            }
            if (source == null) {
                source = optionalText(catalogValues.get("source"));
            }
            if (source == null) {
                source = optionalText(details.get("source"));
            }
            if (adaptationStatus == null) {
                adaptationStatus = optionalText(catalogValues.get("adaptationStatus"));
            }
            if (catalogValues.get("enabled") instanceof Boolean declared) {
                if (Boolean.FALSE.equals(declared)) {
                    enabled = Boolean.FALSE;
                } else if (!Boolean.FALSE.equals(enabled)) {
                    enabled = Boolean.TRUE;
                }
            }
            if (verifiedAt == null) {
                verifiedAt = optionalInstant(catalogValues.get("verifiedAt"));
            }
        }
        return new CatalogMetadata(
                status, provider, source, adaptationStatus, enabled, verifiedAt);
    }

    private static int catalogStatusRank(String status) {
        return switch (status) {
            case RETIRED -> 0;
            case "placeholder" -> 1;
            case UNAVAILABLE -> 2;
            default -> 3;
        };
    }

    // 空字符串统一折叠为 null，避免空值参与 equals 判断。
    public static String optionalText(Object value) {
        return value instanceof String text && !text.isBlank() ? text : null;
    }

    // 无法解析的供应商时间返回 null，不伪造验证时间。
    public static Instant optionalInstant(Object value) {
        if (value instanceof Instant instant) {
            return instant;
        }
        if (value instanceof CharSequence text && !text.toString().isBlank()) {
            try {
                return Instant.parse(text.toString().trim());
            } catch (DateTimeParseException ignored) {
                // 无法解析的供应商时间视为未验证，不伪造时间。
                return null;
            }
        }
        return null;
    }

    public static BigDecimal nonNegative(
            BigDecimal value, BigDecimal defaultValue, String code, String message) {
        var resolved = value == null ? defaultValue : value;
        if (resolved == null || resolved.signum() < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, code, message);
        }
        return resolved;
    }

    public static int positive(int value, String code, String message) {
        if (value <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, code, message);
        }
        return value;
    }

    public static int nonNegative(int value, String code, String message) {
        if (value < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, code, message);
        }
        return value;
    }

    public static Instant now() {
        return Instant.now();
    }
}
