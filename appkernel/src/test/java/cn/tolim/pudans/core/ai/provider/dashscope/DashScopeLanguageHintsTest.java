package cn.tolim.pudans.core.ai.provider.dashscope;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class DashScopeLanguageHintsTest {

    @Test
    void normalizesBcp47AndDialectCodes() {
        assertThat(DashScopeLanguageHints.normalize("zh-CN")).isEqualTo("zh");
        assertThat(DashScopeLanguageHints.normalize("zh-CN-x-shanghai")).isEqualTo("zh");
        assertThat(DashScopeLanguageHints.normalize("zh-yue")).isEqualTo("zh");
        assertThat(DashScopeLanguageHints.normalize("zh-HK")).isEqualTo("zh");
        assertThat(DashScopeLanguageHints.normalize("yue")).isEqualTo("zh");
        assertThat(DashScopeLanguageHints.normalize("en-US")).isEqualTo("en");
        assertThat(DashScopeLanguageHints.normalize("ja-JP")).isEqualTo("ja");
        assertThat(DashScopeLanguageHints.normalize(" ")).isNull();
    }

    @Test
    void onlyChineseAndEnglishAreSupportedByVoiceDesign() {
        assertThat(DashScopeLanguageHints.supportsDesign("zh")).isTrue();
        assertThat(DashScopeLanguageHints.supportsDesign("en")).isTrue();
        assertThat(DashScopeLanguageHints.supportsDesign("yue")).isFalse();
        assertThat(DashScopeLanguageHints.supportsDesign("ja")).isFalse();
    }
}
