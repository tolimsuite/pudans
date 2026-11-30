package cn.tolim.pudans.core.creation.content;

import cn.tolim.pudans.infra.exception.ApiException;
import java.util.Locale;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.util.StringUtils;

final class ContentMediaTypes {

    private static final Set<String> TYPES = Set.of("image", "video", "audio");

    private static final String ALL = "all";

    private ContentMediaTypes() {}

    static String normalizeFilter(String mediaType, String errorCode) {
        if (!StringUtils.hasText(mediaType)) {
            return null;
        }
        var normalized = mediaType.trim().toLowerCase(Locale.ROOT);
        if (ALL.equals(normalized)) {
            return null;
        }
        if (!TYPES.contains(normalized)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, errorCode, "媒体类型无效。");
        }
        return normalized;
    }
}
