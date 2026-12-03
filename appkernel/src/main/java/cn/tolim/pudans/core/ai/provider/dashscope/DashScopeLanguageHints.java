package cn.tolim.pudans.core.ai.provider.dashscope;

import java.util.Locale;
import java.util.Set;
import org.springframework.util.StringUtils;

// DashScope 语音接口使用短语言码，统一转换 BCP-47 与方言标记。
public final class DashScopeLanguageHints {

    private static final Set<String> DESIGN_LANGUAGES = Set.of("zh", "en");

    private DashScopeLanguageHints() {
    }

    // 中文方言统一归到中文，粤语保留独立短码，其他语言取主语言子标签。
    public static String normalize(String language) {
        if (!StringUtils.hasText(language)) {
            return null;
        }
        var value = language.trim().toLowerCase(Locale.ROOT).replace('_', '-');
        if (value.startsWith("zh-yue") || "yue".equals(value) || value.startsWith("zh-hk")) {
            return "yue";
        }
        if (value.startsWith("zh")) {
            return "zh";
        }
        var separator = value.indexOf('-');
        return separator > 0 ? value.substring(0, separator) : value;
    }

    // 音色设计接口只接受中文和英文两种语言提示。
    public static boolean supportsDesign(String languageHint) {
        return languageHint != null && DESIGN_LANGUAGES.contains(languageHint);
    }
}
