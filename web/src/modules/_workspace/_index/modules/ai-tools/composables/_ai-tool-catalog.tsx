export const AI_TOOL_CATEGORIES = ["全部", "精选", "视频工具", "图像工具", "音频与播客", "智能体与沙箱"] as const;

export type AiToolCategory = (typeof AI_TOOL_CATEGORIES)[number];

type AiToolBusinessCategory = Exclude<AiToolCategory, "全部" | "精选">;

export type AiToolReferenceKind = "image" | "image-video" | "none" | "video";

type AiToolResultKind = "audio" | "image" | "prompt" | "video";

export type AiToolBadgeTone = "beta" | "cyan" | "hot" | "new";

export type AiToolBadge = {
    label: string;
    tone: AiToolBadgeTone;
};

export type AiToolParameterOption = {
    label: string;
    value: string;
};

export type AiToolParameter = {
    defaultValue: string;
    dynamicSource?: "duration" | "model" | "quantity" | "ratio" | "resolution";
    key: string;
    label: string;
    modelKind?: "chat" | "image" | "tts" | "video";
    options?: readonly AiToolParameterOption[];
};

export type AiTool = {
    badge?: AiToolBadge;
    category: AiToolBusinessCategory;
    cover: string;
    demoPrompt?: string;
    description: string;
    featured: boolean;
    id: string;
    parameters: readonly AiToolParameter[];
    promptLabel: string;
    promptPlaceholder: string;
    referenceKind: AiToolReferenceKind;
    resultKind: AiToolResultKind;
    safetyNote: string;
    stages: readonly string[];
    title: string;
};

const IMAGE_STAGES = ["正在理解描述", "正在构图与打光", "正在渲染画面细节", "正在生成演示预览"] as const;
const VIDEO_STAGES = ["正在解析分镜", "正在生成关键帧", "正在合成视频片段", "正在写入演示结果"] as const;
const AUDIO_STAGES = ["正在解析文本", "正在合成音色", "正在渲染音频", "正在写入演示结果"] as const;
const AGENT_STAGES = ["正在读取任务", "正在创建沙箱", "正在执行工具", "正在整理执行日志"] as const;

function fixedOptions(...values: string[]): readonly AiToolParameterOption[] {
    return values.map((value) => ({ label: value, value }));
}

const VIDEO_MODEL_PARAMETER: AiToolParameter = {
    defaultValue: "wan3.0-video",
    dynamicSource: "model",
    key: "model",
    label: "视频模型",
    modelKind: "video",
};
const VIDEO_RATIO_PARAMETER: AiToolParameter = {
    defaultValue: "16:9",
    dynamicSource: "ratio",
    key: "ratio",
    label: "画面比例",
};
const VIDEO_DURATION_PARAMETER: AiToolParameter = {
    defaultValue: "4s",
    dynamicSource: "duration",
    key: "duration",
    label: "视频时长",
};
const VIDEO_RESOLUTION_PARAMETER: AiToolParameter = {
    defaultValue: "720P",
    dynamicSource: "resolution",
    key: "resolution",
    label: "清晰度",
};
const IMAGE_MODEL_PARAMETER: AiToolParameter = {
    defaultValue: "qwen-image-2.0-pro",
    dynamicSource: "model",
    key: "model",
    label: "图片模型",
    modelKind: "image",
};
const IMAGE_RESOLUTION_PARAMETER: AiToolParameter = {
    defaultValue: "1024*1024",
    dynamicSource: "resolution",
    key: "resolution",
    label: "输出尺寸",
};
const IMAGE_QUANTITY_PARAMETER: AiToolParameter = {
    defaultValue: "1",
    dynamicSource: "quantity",
    key: "quantity",
    label: "生成数量",
};
const TTS_MODEL_PARAMETER: AiToolParameter = {
    defaultValue: "qwen-audio-3.1-tts-plus",
    dynamicSource: "model",
    key: "model",
    label: "音频模型",
    modelKind: "tts",
};
const TTS_VOICE_PARAMETER: AiToolParameter = {
    defaultValue: "标准女声",
    key: "voice",
    label: "播报音色",
    options: fixedOptions("标准女声", "沉稳男声", "轻快女声", "温暖男声"),
};
const TTS_SPEED_PARAMETER: AiToolParameter = {
    defaultValue: "1.0x",
    key: "speed",
    label: "语速",
    options: fixedOptions("0.9x", "1.0x", "1.1x"),
};
const CHAT_MODEL_PARAMETER: AiToolParameter = {
    defaultValue: "deepseek-flash",
    dynamicSource: "model",
    key: "model",
    label: "执行模型",
    modelKind: "chat",
};
const SANDBOX_SCOPE_PARAMETER: AiToolParameter = {
    defaultValue: "只读工作区",
    key: "scope",
    label: "执行范围",
    options: fixedOptions("只读工作区", "读写工作区", "独立沙箱"),
};
const SANDBOX_RUNTIME_PARAMETER: AiToolParameter = {
    defaultValue: "5 分钟",
    key: "runtime",
    label: "最长运行",
    options: fixedOptions("5 分钟", "10 分钟", "20 分钟"),
};

export const AI_TOOLS: readonly AiTool[] = [
    {
        badge: { label: "Hot", tone: "hot" },
        category: "视频工具",
        cover: "/demo/templates/cyber-city.jpg",
        demoPrompt: "复刻参考视频的推镜节奏与霓虹色调，把主体换成雨夜街区的独行者，35mm 胶片质感。",
        description: "参考爆款镜头，复刻运镜与氛围",
        featured: true,
        id: "video-replicate",
        parameters: [
            VIDEO_MODEL_PARAMETER,
            VIDEO_RATIO_PARAMETER,
            VIDEO_DURATION_PARAMETER,
            VIDEO_RESOLUTION_PARAMETER,
        ],
        promptLabel: "复刻描述",
        promptPlaceholder: "例如：复刻参考视频的运镜节奏与暖色调，把主体换成雨后的街角咖啡馆。",
        referenceKind: "video",
        resultKind: "video",
        safetyNote: "默认 720P、4 秒",
        stages: VIDEO_STAGES,
        title: "视频复刻",
    },
    {
        badge: { label: "New", tone: "new" },
        category: "视频工具",
        cover: "/demo/templates/brand-story.jpg",
        demoPrompt: "保留人物动作，把背景替换成清晨的玻璃温室，光线保持柔和，镜头运动不变。",
        description: "标记画面元素，精准替换细节",
        featured: false,
        id: "smart-edit",
        parameters: [
            VIDEO_MODEL_PARAMETER,
            VIDEO_RATIO_PARAMETER,
            VIDEO_DURATION_PARAMETER,
            VIDEO_RESOLUTION_PARAMETER,
        ],
        promptLabel: "编辑要求",
        promptPlaceholder: "例如：保留人物动作，把背景替换成清晨的玻璃温室，光线保持柔和。",
        referenceKind: "video",
        resultKind: "video",
        safetyNote: "默认 720P、4 秒",
        stages: VIDEO_STAGES,
        title: "智能编辑",
    },
    {
        badge: { label: "4K", tone: "cyan" },
        category: "图像工具",
        cover: "/demo/templates/coast.jpg",
        demoPrompt: "修复低清海岸照片，还原礁石纹理与云层层次，保持自然色彩与胶片颗粒。",
        description: "修复低清旧图，还原纹理细节",
        featured: false,
        id: "smart-upscale",
        parameters: [IMAGE_MODEL_PARAMETER, IMAGE_RESOLUTION_PARAMETER, IMAGE_QUANTITY_PARAMETER],
        promptLabel: "画面描述",
        promptPlaceholder: "可选补充：优先保留皮肤纹理，减少锐化光晕，保持胶片颗粒。",
        referenceKind: "image",
        resultKind: "image",
        safetyNote: "默认 1024×1024、单张",
        stages: IMAGE_STAGES,
        title: "智能超清",
    },
    {
        badge: { label: "New", tone: "new" },
        category: "音频与播客",
        cover: "/demo/templates/podcast.jpg",
        demoPrompt: "欢迎收听本期节目，今天我们聊聊如何把一段普通素材，变成有节奏、有情绪的声音故事。",
        description: "文稿转播客，多音色自然演绎",
        featured: true,
        id: "podcast-voice",
        parameters: [TTS_MODEL_PARAMETER, TTS_VOICE_PARAMETER, TTS_SPEED_PARAMETER],
        promptLabel: "配音文案",
        promptPlaceholder: "粘贴播客文稿，或输入一段想试听的内容。",
        referenceKind: "none",
        resultKind: "audio",
        safetyNote: "默认标准女声、1.0x 语速",
        stages: AUDIO_STAGES,
        title: "播客配音",
    },
    {
        badge: { label: "Beta", tone: "beta" },
        category: "智能体与沙箱",
        cover: "/demo/templates/architecture.jpg",
        demoPrompt: "检查当前工作区的模块划分，输出依赖关系摘要，并给出三条可执行的优化建议。",
        description: "一个入口，调度全部创作工具",
        featured: true,
        id: "all-in-one-sandbox",
        parameters: [CHAT_MODEL_PARAMETER, SANDBOX_SCOPE_PARAMETER, SANDBOX_RUNTIME_PARAMETER],
        promptLabel: "任务指令",
        promptPlaceholder: "例如：读取工作区项目结构，整理发布检查清单并生成 Markdown 报告。",
        referenceKind: "none",
        resultKind: "prompt",
        safetyNote: "默认只读工作区、5 分钟",
        stages: AGENT_STAGES,
        title: "全能沙箱",
    },
];
