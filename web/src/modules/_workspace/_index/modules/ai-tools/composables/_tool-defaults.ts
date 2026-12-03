import {
    type ComposerModelOption,
    type ComposerSettingsValue,
    type ComposerToolMode,
    DEFAULT_COMPOSER_AUDIO_SETTINGS,
    composerDefaultSettings,
    normalizeComposerQuantity,
    normalizeComposerSettings,
} from "@/modules/_workspace/_index/components/floating-chat-composer/composer-types";
import {
    CONVERSATION_DEFAULT_MAX_OUTPUT_TOKENS,
    CONVERSATION_DEFAULT_TEMPERATURE,
} from "@/modules/_workspace/_index/composables/_conversation";
import {
    creationParameterDefinitions,
    safeCreationSettings,
} from "@/modules/_workspace/_index/composables/_creation-parameters";
import {
    type CreationSettingValues,
    creationSettings,
} from "@/modules/_workspace/_index/modules/create/composables/_generation";

import type { AiToolDefinition, AiToolModel } from "./_tool-catalog";

type CostSafeToolSettingsInput = {
    duration?: number;
    filesCount?: number;
    model: AiToolModel;
    quantity?: number;
    ratio?: string;
    resolution?: string;
    speed?: number;
    temperature?: number;
    tool: AiToolDefinition;
    voiceId?: string;
    volume?: number;
};

export type CostSafeToolSubmission =
    | {
          kind: "text";
          maxOutputTokens: number;
          modelId: string;
          temperature: number;
      }
    | {
          kind: "media";
          mediaMode: "audio" | "image" | "video";
          modelId: string;
          operation: "edit" | "speech" | "text";
          settings: Record<string, boolean | number | string>;
      };

// 工具模型转成创作编辑器统一模型结构，参数键仍来自模型声明。
export function toolModelOption(tool: AiToolDefinition, model: AiToolModel | undefined): ComposerModelOption | null {
    if (!model?.creation || tool.mediaType === "text") {
        return null;
    }

    const kind = tool.mediaType === "audio" ? "podcast" : tool.mediaType;
    const parameterKeys = creationParameterDefinitions(model.creation, kind).map((definition) => definition.key);

    if (kind === "podcast" && declaresVoiceParameter(model.creation) && !parameterKeys.includes("voiceId")) {
        parameterKeys.push("voiceId");
    }

    return {
        id: model.logicalId,
        label: model.label,
        model: model.creation,
        parameterKeys,
        provider: model.provider,
        requestId: model.id,
        supportedModes: model.creation.supportedModes ?? undefined,
    };
}

// 语音模型的音色是无枚举自由值，需要单独保留参数键供提交使用。
function declaresVoiceParameter(model: NonNullable<AiToolModel["creation"]>): boolean {
    return (model.params ?? []).some((parameter) => {
        const values = parameter as Record<string, unknown>;
        const key = typeof values.key === "string" ? values.key : values.name;

        return key === "voiceId" || key === "voice_id";
    });
}

export function toolComposerMode(tool: AiToolDefinition): ComposerToolMode {
    return tool.key === "generate_video" ? "text" : "default";
}

export function toolDefaultSettings(
    tool: AiToolDefinition,
    model: AiToolModel | undefined,
): ComposerSettingsValue | null {
    if (tool.mediaType === "text") {
        return null;
    }

    const option = toolModelOption(tool, model);

    return option ? composerDefaultSettings(tool.mediaType, option, toolComposerMode(tool)) : null;
}

// 提交前统一收敛参数，缺失值一律落到模型声明或安全默认值，空值不会下发。
export function costSafeToolSettings(input: CostSafeToolSettingsInput): CostSafeToolSubmission {
    const { model, tool } = input;

    if (tool.mediaType === "text") {
        if (!model.chat?.id) {
            throw new Error("当前文本工具没有可用模型，请刷新后重试。");
        }

        return {
            kind: "text",
            maxOutputTokens: CONVERSATION_DEFAULT_MAX_OUTPUT_TOKENS,
            modelId: model.chat.id,
            temperature: clamp(finiteNumber(input.temperature) ?? CONVERSATION_DEFAULT_TEMPERATURE, 0, 2),
        };
    }

    const creation = model.creation;
    const option = toolModelOption(tool, model);

    if (!creation?.id || !option) {
        throw new Error("当前工具没有可用模型，请刷新后重试。");
    }
    const creationId = creation.id;

    if (tool.mediaType === "audio") {
        return voiceSubmission(input, creation, creationId, option);
    }
    if (tool.mediaType === "video") {
        return videoSubmission(input, creation, creationId, option);
    }

    return imageSubmission(input, creation, creationId, option);
}

function voiceSubmission(
    input: CostSafeToolSettingsInput,
    creation: NonNullable<AiToolModel["creation"]>,
    creationId: string,
    option: ComposerModelOption,
): CostSafeToolSubmission {
    const voiceId = input.voiceId?.trim();

    if (!voiceId) {
        throw new Error("请选择可用音色后再提交。");
    }
    if (!(option.parameterKeys ?? []).includes("voiceId")) {
        throw new Error("当前语音模型未声明音色参数，无法提交合成。");
    }

    const settings = safeCreationSettings(
        creation,
        "podcast",
        creationSettings(
            creationSettingValues({
                mediaMode: "audio",
                operation: "speech",
                option,
                quantity: 1,
                settings: blankSettings(),
                voice: {
                    speed: clamp(finiteNumber(input.speed) ?? DEFAULT_COMPOSER_AUDIO_SETTINGS.speed, 0.5, 2),
                    voiceId,
                    volume: clamp(finiteNumber(input.volume) ?? DEFAULT_COMPOSER_AUDIO_SETTINGS.volume, 0, 100),
                },
            }),
        ),
    );

    if (typeof settings.voiceId !== "string" || !settings.voiceId.trim()) {
        throw new Error("当前语音模型未能保留音色参数，无法提交合成。");
    }

    return {
        kind: "media",
        mediaMode: "audio",
        modelId: creationId,
        operation: "speech",
        settings,
    };
}

function videoSubmission(
    input: CostSafeToolSettingsInput,
    creation: NonNullable<AiToolModel["creation"]>,
    creationId: string,
    option: ComposerModelOption,
): CostSafeToolSubmission {
    const defaults = composerDefaultSettings("video", option, "text");
    const settings = safeCreationSettings(
        creation,
        "video",
        creationSettings(
            creationSettingValues({
                mediaMode: "video",
                operation: "text",
                option,
                quantity: 1,
                settings: normalizeComposerSettings(
                    "video",
                    option,
                    {
                        ...defaults,
                        duration: finiteNumber(input.duration) ?? defaults.duration,
                        resolution: textValue(input.resolution) ?? defaults.resolution,
                    },
                    "text",
                ),
            }),
        ),
    );

    return {
        kind: "media",
        mediaMode: "video",
        modelId: creationId,
        operation: "text",
        settings,
    };
}

function imageSubmission(
    input: CostSafeToolSettingsInput,
    creation: NonNullable<AiToolModel["creation"]>,
    creationId: string,
    option: ComposerModelOption,
): CostSafeToolSubmission {
    const operation = input.tool.key === "edit_image" ? "edit" : "text";

    if (operation === "edit" && (input.filesCount ?? 0) < 1) {
        throw new Error("请先上传要编辑的图片。");
    }

    const defaults = composerDefaultSettings("image", option, "default");
    const settings = safeCreationSettings(
        creation,
        "image",
        creationSettings(
            creationSettingValues({
                mediaMode: "image",
                operation,
                option,
                quantity: operation === "edit" ? 1 : normalizeComposerQuantity(option, "image", input.quantity),
                settings: normalizeComposerSettings(
                    "image",
                    option,
                    {
                        ...defaults,
                        ratio: textValue(input.ratio) ?? defaults.ratio,
                        resolution: textValue(input.resolution) ?? defaults.resolution,
                    },
                    "default",
                ),
            }),
        ),
    );

    return {
        kind: "media",
        mediaMode: "image",
        modelId: creationId,
        operation,
        settings,
    };
}

function creationSettingValues(input: {
    mediaMode: "audio" | "image" | "video";
    operation: "edit" | "speech" | "text";
    option: ComposerModelOption;
    quantity: number;
    settings: ComposerSettingsValue;
    voice?: { speed: number; voiceId: string; volume: number };
}): CreationSettingValues {
    return {
        audioEnabled: false,
        audioSettings: input.voice ?? {
            speed: DEFAULT_COMPOSER_AUDIO_SETTINGS.speed,
            volume: DEFAULT_COMPOSER_AUDIO_SETTINGS.volume,
        },
        mediaMode: input.mediaMode,
        multiCamera: false,
        operation: input.operation,
        parameterKeys: input.option.parameterKeys ?? [],
        provider: input.option.provider,
        quantity: input.quantity,
        settings: {
            background: input.settings.background,
            duration: input.settings.duration,
            previewMode: input.settings.previewMode,
            ratio: input.settings.ratio,
            resolution: input.settings.resolution,
        },
    };
}

function blankSettings(): ComposerSettingsValue {
    return {
        background: "auto",
        duration: 1,
        previewMode: false,
        ratio: "",
        resolution: "",
    };
}

function finiteNumber(value: number | undefined): number | undefined {
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function textValue(value: string | undefined): string | undefined {
    const normalized = value?.trim();

    return normalized || undefined;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}
