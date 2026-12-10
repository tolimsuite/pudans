package cn.tolim.pudans.core.creation.provider;

import cn.tolim.pudans.infra.exception.ApiException;
import java.util.Locale;

// 识别供应商限流和并发压力，任务层据此给用户明确提示。
public final class ProviderRateLimits {

    private static final int MAX_CAUSE_DEPTH = 10;

    private ProviderRateLimits() {}

    public static boolean isRateLimited(Throwable error) {
        var current = error;
        for (var depth = 0; current != null && depth < MAX_CAUSE_DEPTH; depth++) {
            if (current instanceof MediaGenerationGateway.Failure failure
                    && MediaGenerationGateway.RATE_LIMITED_CODE.equals(failure.code())) {
                return true;
            }
            if (current instanceof ApiException api
                    && (api.getStatusCode().value() == 429
                            || containsRateLimit(api.getCode())
                            || containsRateLimit(api.getReason()))) {
                return true;
            }
            if (current instanceof com.alibaba.dashscope.exception.ApiException sdk) {
                var status = sdk.getStatus();
                if (status != null
                        && (status.getStatusCode() == 429
                                || containsRateLimit(status.getCode())
                                || containsRateLimit(status.getMessage()))) {
                    return true;
                }
            }
            if (containsRateLimit(current.getMessage())) {
                return true;
            }
            current = current.getCause();
        }
        return false;
    }

    private static boolean containsRateLimit(String value) {
        if (value == null) {
            return false;
        }
        var text = value.toLowerCase(Locale.ROOT);
        return text.contains("429")
                || text.contains("too many requests")
                || text.contains("rate limit")
                || text.contains("ratelimit")
                || text.contains("throttl")
                || text.contains("limit exceeded")
                || text.contains("concurrent")
                || text.contains("请求过于频繁")
                || text.contains("并发")
                || text.contains("限流");
    }
}
