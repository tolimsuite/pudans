package cn.tolim.pudans.core.webhook;

import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Slf4j
@Component
public class OutboundRequestValidator {

    private static final Set<String> FORBIDDEN_HEADERS =
            Set.of("host", "authorization", "cookie", "set-cookie", "content-length", "transfer-encoding",
                    "connection", "upgrade", "proxy-authorization", "proxy-connection", "te", "trailer");

    private static final Pattern IPV4_LITERAL = Pattern.compile("\\d{1,3}(\\.\\d{1,3}){3}");

    private static final Set<String> FORBIDDEN_HOSTS =
            Set.of("localhost", "localhost.localdomain", "metadata", "metadata.google.internal");

    // 拒绝指向本机与云元数据服务的主机名。
    public static boolean isForbiddenHost(String host) {
        return host != null && FORBIDDEN_HOSTS.contains(host.toLowerCase(Locale.ROOT));
    }

    // 判断地址是否属于内网、回环或保留网段。
    public static boolean isBlocked(InetAddress address) {
        if (address == null) {
            return true;
        }
        if (address.isAnyLocalAddress()
                || address.isLoopbackAddress()
                || address.isLinkLocalAddress()
                || address.isSiteLocalAddress()
                || address.isMulticastAddress()) {
            return true;
        }
        var bytes = address.getAddress();
        if (bytes.length == 4) {
            var first = Byte.toUnsignedInt(bytes[0]);
            var second = Byte.toUnsignedInt(bytes[1]);
            if (first == 0
                    || (first == 100 && second >= 64 && second <= 127)
                    || (first == 198 && (second == 18 || second == 19))
                    || first >= 240) {
                return true;
            }
        }
        if (bytes.length == 16) {
            var first = bytes[0] & 0xFE;
            if (first == 0xFC) {
                return true;
            }
            if ((bytes[0] & 0xFF) == 0xFF) {
                return true;
            }
        }
        return false;
    }

    // 去掉 IPv6 字面量外层的方括号。
    public static String stripBrackets(String host) {
        if (host != null && host.startsWith("[") && host.endsWith("]")) {
            return host.substring(1, host.length() - 1);
        }
        return host;
    }

    // 识别 IPv4、IPv6 及非常规数字字面量。
    public static boolean isIpLiteral(String host) {
        if (host == null) {
            return false;
        }
        if (host.indexOf(':') >= 0 || IPV4_LITERAL.matcher(host).matches()) {
            return true;
        }
        // 纯数字、十六进制和非常规点分形式会被底层解析成 IPv4，必须按字面量处理。
        return host.matches("\\d+") || host.matches("0[xX][0-9a-fA-F]+") || host.matches("[0-9.]+");
    }

    // 无法解析的字面量按不可路由处理，宁可拒绝。
    public static boolean isBlockedLiteral(String host) {
        if (host != null && host.matches("[0-9.]+") && !IPV4_LITERAL.matcher(host).matches()) {
            return true;
        }
        try {
            return isBlocked(InetAddress.getByName(host));
        } catch (UnknownHostException e) {
            return true;
        }
    }

    // 解析并校验 URL 结构，空值直接拒绝。
    private static URI parse(String url, String subject) {
        if (!StringUtils.hasText(url)) {
            throw new IllegalArgumentException(subject + " 不能为空。");
        }
        try {
            return new URI(url.trim());
        } catch (Exception e) {
            throw new IllegalArgumentException(subject + " 不是有效的 URI。", e);
        }
    }

    // 校验目标仅使用 HTTP(S) 且解析到可路由地址。
    public void validate(String url) {
        validate(url, "Webhook URL");
    }

    // 按调用方语义复用同一套出站地址校验。
    public void validate(String url, String subject) {
        var uri = parse(url, subject);
        var scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            throw new IllegalArgumentException(subject + " 仅允许使用 HTTP 和 HTTPS。");
        }
        var host = uri.getHost();
        if (!StringUtils.hasText(host)) {
            throw new IllegalArgumentException(subject + " 必须包含主机名。");
        }
        if (isForbiddenHost(host)) {
            throw new IllegalArgumentException("不允许使用 " + subject + " 目标 [" + host + "]。");
        }
        InetAddress[] addresses;
        try {
            addresses = InetAddress.getAllByName(host);
        } catch (UnknownHostException e) {
            throw new IllegalArgumentException("无法解析 " + subject + " 主机 [" + host + "]。", e);
        }
        for (var address : addresses) {
            if (isBlocked(address)) {
                throw new IllegalArgumentException(
                        subject + " 目标 [" + host + "] 解析到不可路由的地址。");
            }
        }
    }

    // 过滤禁止的请求头与内部签名头。
    public Map<String, String> sanitizeHeaders(Map<String, String> headers) {
        var sanitized = new LinkedHashMap<String, String>();
        if (headers == null) {
            return sanitized;
        }
        headers.forEach((name, value) -> {
            if (!StringUtils.hasText(name) || value == null) {
                return;
            }
            var normalized = name.toLowerCase(Locale.ROOT);
            if (FORBIDDEN_HEADERS.contains(normalized) || normalized.startsWith("x-pudans-")) {
                log.warn("丢弃被禁止的 Webhook 请求头 [{}]", name);
                return;
            }
            sanitized.put(name, value);
        });
        return sanitized;
    }
}
