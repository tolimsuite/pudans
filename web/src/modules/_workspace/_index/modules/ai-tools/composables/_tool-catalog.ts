import type { AiChatCatalog, AiCreationCatalog, AiCreationMediaMode, AiCreationModel } from "@pudans-dev/api-client";

import type { AiCapability } from "@/modules/_workspace/_console/modules/dans/composables/_dans";
import {
    type AiChatModelChoice,
    chatModelChoices,
} from "@/modules/_workspace/_index/components/ai-chat-composer/chat-input-catalog";
import { creationModelLogicalId } from "@/modules/_workspace/_index/composables/_creation-parameters";

export type AiToolKey = "generate_text" | "generate_image" | "generate_video" | "generate_tts" | "edit_image";

export type AiToolMediaType = "text" | "image" | "video" | "audio";

type AiToolCapabilityKey = "chat" | "audio" | "image" | "video";

export type AiToolModel = {
    chat?: AiChatModelChoice;
    creation?: AiCreationModel;
    id: string;
    label: string;
    logicalId: string;
    provider?: string;
};

export type AiToolDefinition = {
    badge?: "HOT" | "NEW";
    capabilityKey: AiToolCapabilityKey;
    description: string;
    enabled: boolean;
    key: AiToolKey;
    label: string;
    mediaType: AiToolMediaType;
    models: readonly AiToolModel[];
    operation?: "text" | "edit" | "speech";
};

type AiToolCatalogInput = {
    capabilities: readonly AiCapability[] | undefined;
    chatCatalog: AiChatCatalog | undefined;
    creationCatalog: AiCreationCatalog | undefined;
};

const TEXT_MODEL_PROVIDERS = new Set(["deepseek", "minimax", "tokenhub"]);

// 工具入口固定为五个，模型只从真实目录按操作隔离后填充。
export function buildAiTools(input: AiToolCatalogInput): AiToolDefinition[] {
    const imageMode = input.creationCatalog?.mediaModes?.find((mode) => mode.id === "image");
    const videoMode = input.creationCatalog?.mediaModes?.find((mode) => mode.id === "video");
    const audioMode = input.creationCatalog?.mediaModes?.find((mode) => mode.id === "audio");

    return [
        {
            capabilityKey: "chat",
            description: "调用工作区内的 DeepSeek、MiniMax 或 TokenHub 模型生成文本，结果保存到新建会话。",
            enabled: capabilityEnabled(input.capabilities, "chat"),
            key: "generate_text",
            label: "文本生成",
            mediaType: "text",
            models: textToolModels(input.chatCatalog),
        },
        {
            badge: operationBadge(imageMode, "text"),
            capabilityKey: "image",
            description: "根据提示词生成图像，完成后自动归档到个人资产。",
            enabled: capabilityEnabled(input.capabilities, "image"),
            key: "generate_image",
            label: "图像生成",
            mediaType: "image",
            models: creationToolModels(imageMode, "text"),
            operation: "text",
        },
        {
            badge: operationBadge(videoMode, "text"),
            capabilityKey: "video",
            description: "根据提示词生成视频，可配置分辨率与时长。",
            enabled: capabilityEnabled(input.capabilities, "video"),
            key: "generate_video",
            label: "视频生成",
            mediaType: "video",
            models: creationToolModels(videoMode, "text"),
            operation: "text",
        },
        {
            badge: operationBadge(audioMode, "speech"),
            capabilityKey: "audio",
            description: "将文本转换为语音，使用真实音色、语速与音量设置。",
            enabled: capabilityEnabled(input.capabilities, "audio"),
            key: "generate_tts",
            label: "语音合成",
            mediaType: "audio",
            models: creationToolModels(audioMode, "speech"),
            operation: "speech",
        },
        {
            badge: operationBadge(imageMode, "edit"),
            capabilityKey: "image",
            description: "上传图片并按提示词编辑，完成后自动归档到个人资产。",
            enabled: capabilityEnabled(input.capabilities, "image"),
            key: "edit_image",
            label: "图像编辑",
            mediaType: "image",
            models: creationToolModels(imageMode, "edit"),
            operation: "edit",
        },
    ];
}

// 文本工具只保留 DeepSeek、MiniMax 与 TokenHub 渠道模型，避免跨模态混选。
function textToolModels(catalog: AiChatCatalog | undefined): AiToolModel[] {
    return chatModelChoices(catalog).flatMap((choice) => {
        const provider = choice.provider.trim().toLowerCase();

        if (!TEXT_MODEL_PROVIDERS.has(provider)) {
            return [];
        }

        return [
            {
                chat: choice,
                id: choice.id,
                label: choice.label,
                logicalId: choice.logicalName?.trim() || choice.id,
                provider: choice.provider,
            },
        ];
    });
}

// 创作模型必须显式声明目标操作，未声明能力的模型不会进入对应工具。
function creationToolModels(mode: AiCreationMediaMode | undefined, operation: string): AiToolModel[] {
    const seen = new Set<string>();

    return (mode?.models ?? []).flatMap((model) => {
        const id = model.id?.trim();
        const logicalId = creationModelLogicalId(model);

        if (!id || !logicalId || model.enabled === false || seen.has(id)) {
            return [];
        }
        if (!model.supportedModes?.includes(operation)) {
            return [];
        }

        seen.add(id);

        return [
            {
                creation: model,
                id,
                label: model.label?.trim() || model.logicalName?.trim() || id,
                logicalId,
                provider: model.provider?.trim() || undefined,
            },
        ];
    });
}

function capabilityEnabled(capabilities: readonly AiCapability[] | undefined, key: string): boolean {
    return capabilities?.find((capability) => capability.key === key)?.enabled !== false;
}

// 角标只读取后台元数据，没有配置时不生成任何标记。
function operationBadge(mode: AiCreationMediaMode | undefined, operation: string): "HOT" | "NEW" | undefined {
    const metadata = mode?.operations?.find((item) => item.key === operation)?.metadata as
        Record<string, unknown> | undefined;
    const badge = typeof metadata?.badge === "string" ? metadata.badge.trim().toUpperCase() : "";

    if (badge === "HOT" || badge === "NEW") {
        return badge;
    }
    if (metadata?.hot === true) {
        return "HOT";
    }
    if (metadata?.new === true) {
        return "NEW";
    }

    return undefined;
}
