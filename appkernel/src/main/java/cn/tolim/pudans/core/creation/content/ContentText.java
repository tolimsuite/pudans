package cn.tolim.pudans.core.creation.content;

import java.util.List;
import java.util.UUID;
import org.springframework.util.StringUtils;

final class ContentText {

    private ContentText() {}

    // 标签去空白去重并保持输入顺序。
    static List<String> normalizedTags(List<String> tags) {
        if (tags == null) {
            return List.of();
        }
        return tags.stream()
                .filter(StringUtils::hasText)
                .map(String::trim)
                .distinct()
                .toList();
    }

    // 可空文本统一去空白，空串归一为 null。
    static String normalizeNullable(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }

    // 历史脏数据可能不是合法 UUID，解析失败按缺失处理。
    static UUID parseUuid(String value) {
        try {
            return UUID.fromString(value);
        } catch (RuntimeException error) {
            return null;
        }
    }
}
