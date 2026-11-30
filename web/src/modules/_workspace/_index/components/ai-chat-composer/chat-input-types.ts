export type AiChatComposerAddAction = "cloud-computer" | "create-material" | "library" | "upload";

export type AiChatComposerCapsule = {
    id: string;
    kind: AiChatComposerFeatureKind;
    label: string;
};

export type AiChatComposerFeatureKind =
    | "ai-table"
    | "bitable"
    | "board"
    | "cloud-docs"
    | "image"
    | "knowledge-base"
    | "map"
    | "markdown-notes"
    | "meetings"
    | "music-generation"
    | "podcast"
    | "ppt"
    | "tasks"
    | "transcription"
    | "video"
    | "writing";

export type AiChatComposerFeatureParams = {
    audio?: boolean;
    background?: string;
    duration?: string;
    model?: string;
    modelId?: string;
    previewMode?: boolean;
    quantity?: number;
    ratio?: string;
    resolution?: string;
    size?: string;
    voice?: string;
};

export type AiChatComposerMode = "expert" | "fast";

export type AiChatComposerPanel = "add" | "plugins" | "project" | "skills" | null;

export type AiChatComposerRequest = {
    capsule: AiChatComposerCapsule | null;
    files: File[];
    modelId?: string;
    params: AiChatComposerFeatureParams;
    projectId?: string;
    prompt: string;
    reasoning?: string;
    recordingSeconds: number | null;
    skills: AiChatComposerCapsule[];
};

export type AiChatComposerVariant = "chat" | "work";

export type AiChatComposerSkill = {
    description?: string;
    id: string;
    kind: AiChatComposerFeatureKind;
    label: string;
};

export type AiChatComposerTool =
    "chat" | "image" | "podcast" | "ppt" | "project" | "transcription" | "video" | "writing";

export const AI_CHAT_FEATURE_PLACEHOLDERS: Record<AiChatComposerFeatureKind, string> = {
    "ai-table": "描述表格结构或要处理的数据",
    bitable: "描述多维表格的字段和视图",
    board: "描述你想画的内容或流程",
    "cloud-docs": "输入文档主题或要整理的内容",
    image: "描述你想要的图片",
    "knowledge-base": "输入要查找或整理的知识内容",
    map: "搜索地点、路线或出行方案",
    "markdown-notes": "输入要记录的 Markdown 内容",
    meetings: "输入会议主题或要查询的会议",
    "music-generation": "描述你想生成的音乐",
    podcast: "输入播客主题或上传文稿",
    ppt: "输入主题，生成一份 PPT",
    tasks: "描述要创建或更新的任务",
    transcription: "选择录音，或输入需要转写的内容",
    video: "描述你想要的视频",
    writing: "输入主题和写作要求",
};

export const AI_CHAT_TOOL_FEATURE: Partial<Record<AiChatComposerFeatureKind, AiChatComposerTool>> = {
    image: "image",
    podcast: "podcast",
    ppt: "ppt",
    transcription: "transcription",
    video: "video",
    writing: "writing",
};

export const AI_CHAT_TOOL_LABELS: Record<AiChatComposerTool, string> = {
    chat: "对话",
    image: "图片生成",
    podcast: "AI 播客",
    ppt: "PPT 生成",
    project: "项目",
    transcription: "录音转写",
    video: "视频生成",
    writing: "帮我写作",
};

export const AI_CHAT_TOOL_PLACEHOLDERS: Record<AiChatComposerTool, string> = {
    chat: "发消息或按住空格说话...",
    image: AI_CHAT_FEATURE_PLACEHOLDERS.image,
    podcast: AI_CHAT_FEATURE_PLACEHOLDERS.podcast,
    ppt: AI_CHAT_FEATURE_PLACEHOLDERS.ppt,
    project: "输入项目需求，整理任务和资料",
    transcription: AI_CHAT_FEATURE_PLACEHOLDERS.transcription,
    video: AI_CHAT_FEATURE_PLACEHOLDERS.video,
    writing: AI_CHAT_FEATURE_PLACEHOLDERS.writing,
};
