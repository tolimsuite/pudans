import type { SelectOptionGroup } from "tdesign-react";

const VOICE_LANGUAGE_OPTIONS: SelectOptionGroup[] = [
    {
        group: "中文",
        children: [{ label: "中文", value: "zh" }],
    },
    {
        group: "外语",
        children: [
            { label: "英语", value: "en" },
            { label: "法语", value: "fr" },
            { label: "德语", value: "de" },
            { label: "日语", value: "ja" },
            { label: "韩语", value: "ko" },
            { label: "俄语", value: "ru" },
            { label: "葡萄牙语", value: "pt" },
            { label: "泰语", value: "th" },
            { label: "印尼语", value: "id" },
            { label: "越南语", value: "vi" },
            { label: "意大利语", value: "it" },
            { label: "西班牙语", value: "es" },
            { label: "马来语", value: "ms" },
            { label: "菲律宾语", value: "fil" },
            { label: "阿拉伯语", value: "ar" },
        ],
    },
];

const VOICE_DESIGN_LANGUAGE_OPTIONS: SelectOptionGroup[] = [
    {
        group: "中文",
        children: [{ label: "中文", value: "zh" }],
    },
    {
        group: "外语",
        children: [{ label: "英语", value: "en" }],
    },
];

const LANGUAGE_ALIASES: Record<string, string> = {
    "de-DE": "de",
    "en-GB": "en",
    "en-US": "en",
    "es-ES": "es",
    "fr-FR": "fr",
    "ja-JP": "ja",
    "ko-KR": "ko",
    "ru-RU": "ru",
};

const LANGUAGE_PREVIEW_TEXT: Record<string, string> = {
    ar: "مرحبًا، هذا اختبار للصوت.",
    de: "Hallo, dies ist ein Sprachtest.",
    en: "Hello, this is a voice preview.",
    es: "Hola, esta es una prueba de voz.",
    fil: "Kumusta, ito ay isang pagsubok ng boses.",
    fr: "Bonjour, ceci est un test vocal.",
    id: "Halo, ini adalah uji suara.",
    it: "Ciao, questo è un test vocale.",
    ja: "こんにちは、これは音声テストです。",
    ko: "안녕하세요, 이것은 음성 테스트입니다.",
    ms: "Helo, ini ialah ujian suara.",
    pt: "Olá, este é um teste de voz.",
    ru: "Здравствуйте, это тест голоса.",
    th: "สวัสดี นี่คือการทดสอบเสียง",
    vi: "Xin chào, đây là bản thử giọng nói.",
    zh: "你好，这是一段语音试听。",
};

// 兼容旧数据中的地区化语言代码，统一为下拉选项值。
export function normalizeVoiceLanguage(value?: string): string | undefined {
    const text = value?.trim();
    if (!text) {
        return undefined;
    }
    const lower = text.toLowerCase();
    if (lower === "yue" || lower.startsWith("zh")) {
        return "zh";
    }

    return LANGUAGE_ALIASES[text] ?? text;
}

// 音色设计仅支持中英文，克隆音色按官方复刻能力提供语言。
export function voiceLanguageOptions(kind?: string): SelectOptionGroup[] {
    return kind === "DESIGNED" ? VOICE_DESIGN_LANGUAGE_OPTIONS : VOICE_LANGUAGE_OPTIONS;
}

export function supportsVoiceLanguage(kind: string | undefined, value?: string): boolean {
    const language = normalizeVoiceLanguage(value);

    return Boolean(
        language &&
        voiceLanguageOptions(kind).some((group) => group.children.some((option) => option.value === language)),
    );
}

// 界面展示语言名称，未知代码保留原值便于排查。
export function voiceLanguageLabel(value?: string): string | undefined {
    const language = normalizeVoiceLanguage(value);
    if (!language) {
        return undefined;
    }
    for (const group of VOICE_LANGUAGE_OPTIONS) {
        const option = group.children.find((item) => item.value === language);
        if (option?.label) {
            return option.label;
        }
    }

    return language;
}

// 按语言返回默认试听文案，未知语言不覆盖用户输入。
export function defaultVoicePreviewText(value?: string): string {
    const language = normalizeVoiceLanguage(value);

    return language ? (LANGUAGE_PREVIEW_TEXT[language] ?? "") : "";
}
