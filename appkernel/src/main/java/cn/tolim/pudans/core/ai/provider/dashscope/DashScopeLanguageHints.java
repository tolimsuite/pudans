package cn.tolim.pudans.core.ai.provider.dashscope;

import java.util.Locale;
import java.util.Set;
import org.springframework.util.StringUtils;

// DashScope 语音接口使用短语言码，统一转换 BCP-47 与方言标记。
public final class DashScopeLanguageHints {

    private static final Set<String> DESIGN_LANGUAGES = Set.of("zh", "en");

    private DashScopeLanguageHints() {
    }

    // DashScope 语言提示只接受语言级代码，中文方言统一归到 zh。
    public static String normalize(String language) {
        if (!StringUtils.hasText(language)) {
            return null;
        }
        var value = language.trim().toLowerCase(Locale.ROOT).replace('_', '-');
        if ("yue".equals(value) || value.startsWith("zh")) {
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
