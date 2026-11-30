package cn.tolim.pudans.core.agent.sandbox;

import java.time.Duration;
import java.util.Set;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Getter
@Setter
@Component
@ConfigurationProperties(prefix = "pudans.sandbox")
public class SandboxProperties {

    private static final Duration DEFAULT_TTL = Duration.ofHours(24);

    static final int MIN_TTL_SECONDS = 60;

    static final int MAX_TTL_SECONDS = 24 * 60 * 60;

    private boolean enabled;

    private String provider = "agentrun";

    private String apiKey;

    private String accountId;

    private String region;

    private String dataPlaneBaseUrl;

    private String template;

    private Set<String> allowedTemplates = Set.of();

    private String mcpServerUrl;

    private String workspaceRoot = "/home/pudans/workspace";

    private Duration defaultTtl = DEFAULT_TTL;

    private int maxTtlSeconds = MAX_TTL_SECONDS;

    private Duration leaseTtl = Duration.ofMinutes(10);

    private int defaultExecTimeoutSeconds = 120;

    private int maxOutputBytes = 64 * 1024;

    private int maxFileBytes = 512 * 1024;

    private int connectTimeoutSeconds = 30;

    private int readTimeoutSeconds = 120;

    private int maxRetries = 3;

    private Duration snapshotTtl = Duration.ofDays(7);

    private E2b e2b = new E2b();

    // 只有完整凭据和模板配置时才启用真实供应商。
    public boolean configured(String requestedProvider) {
        if (!enabled
                || !StringUtils.hasText(requestedProvider)) {
            return false;
        }
        if (isE2b(requestedProvider)) {
            return e2b != null && e2b.configured();
        }
        if (!requestedProvider.equalsIgnoreCase(provider)) {
            return false;
        }
        if (!StringUtils.hasText(apiKey)
                || !StringUtils.hasText(template)
                || !StringUtils.hasText(mcpServerUrl)
                || !StringUtils.hasText(workspaceRoot)
                || !StringUtils.hasText(provider)) {
            return false;
        }
        return StringUtils.hasText(dataPlaneBaseUrl)
                || (StringUtils.hasText(accountId) && StringUtils.hasText(region));
    }

    public String defaultTemplate(String requestedProvider) {
        return isE2b(requestedProvider) ? e2b.getTemplate() : template;
    }

    // 只允许默认模板和显式白名单，避免客户端透传任意环境镜像。
    public boolean allowsTemplate(String requestedProvider, String requestedTemplate) {
        if (!StringUtils.hasText(requestedTemplate)) {
            return true;
        }
        var requested = requestedTemplate.trim();
        var configured = defaultTemplate(requestedProvider);
        if (StringUtils.hasText(configured) && requested.equals(configured.trim())) {
            return true;
        }
        return allowedTemplates != null
                && allowedTemplates.stream()
                        .anyMatch(value -> StringUtils.hasText(value)
                                && requested.equals(value.trim()));
    }

    public String defaultRegion(String requestedProvider) {
        return isE2b(requestedProvider) ? null : region;
    }

    public String defaultWorkspaceRoot(String requestedProvider) {
        return isE2b(requestedProvider) ? e2b.getWorkspaceRoot() : workspaceRoot;
    }

    public static boolean isE2b(String requestedProvider) {
        return "e2b".equalsIgnoreCase(requestedProvider);
    }

    // 空闲超时取默认生命周期且限制在供应商可接受的正整数范围。
    public int sandboxIdleTimeoutSeconds() {
        var seconds = normalizedDefaultTtl().toSeconds();
        return (int) Math.max(1, Math.min(seconds, Integer.MAX_VALUE));
    }

    public int normalizedDefaultExecTimeoutSeconds() {
        return Math.max(1, Math.min(defaultExecTimeoutSeconds, 300));
    }

    public int normalizedMaxOutputBytes() {
        return Math.max(1_024, maxOutputBytes);
    }

    public int normalizedMaxFileBytes() {
        return Math.max(1_024, maxFileBytes);
    }

    public int normalizedConnectTimeoutSeconds() {
        return Math.max(1, connectTimeoutSeconds);
    }

    public int normalizedReadTimeoutSeconds() {
        return Math.max(1, readTimeoutSeconds);
    }

    public int normalizedMaxRetries() {
        return Math.max(0, maxRetries);
    }

    public Duration normalizedLeaseTtl() {
        if (leaseTtl == null || leaseTtl.isZero() || leaseTtl.isNegative()) {
            return Duration.ofMinutes(10);
        }
        return leaseTtl;
    }

    public Duration normalizedSnapshotTtl() {
        if (snapshotTtl == null || snapshotTtl.isZero() || snapshotTtl.isNegative()) {
            return Duration.ofDays(7);
        }
        return snapshotTtl;
    }

    public int normalizedMaxTtlSeconds() {
        // 最长寿命夹在硬性边界内，避免越界配置。
        return Math.min(MAX_TTL_SECONDS, Math.max(MIN_TTL_SECONDS, maxTtlSeconds));
    }

    // 默认寿命收敛到可配置的最小与最大范围内。
    public Duration normalizedDefaultTtl() {
        var value = defaultTtl == null || defaultTtl.isZero() || defaultTtl.isNegative()
                ? DEFAULT_TTL
                : defaultTtl;
        var seconds = Math.max(
                MIN_TTL_SECONDS, Math.min(value.toSeconds(), normalizedMaxTtlSeconds()));
        return Duration.ofSeconds(seconds);
    }

    @Getter
    @Setter
    public static class E2b {

        static final String DEFAULT_API_BASE_URL =
                "https://api.cn-beijing.e2b.fc.aliyuncs.com";

        static final String DEFAULT_DOMAIN = "cn-beijing.e2b.fc.aliyuncs.com";

        private String apiKey;

        private String apiBaseUrl = DEFAULT_API_BASE_URL;

        private String domain = DEFAULT_DOMAIN;

        private String template = "";

        private String workspaceRoot = "/home/user";

        private String runUser = "user";

        private String persistenceMode = "TAR";

        public boolean configured() {
            // 工作区必须是绝对路径，否则无法在沙箱内定位。
            return StringUtils.hasText(apiKey)
                    && StringUtils.hasText(apiBaseUrl)
                    && StringUtils.hasText(domain)
                    && StringUtils.hasText(workspaceRoot)
                    && workspaceRoot.startsWith("/");
        }
    }
}
