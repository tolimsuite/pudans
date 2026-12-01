"use client";

import { useMemo, useState } from "react";

import dynamic from "next/dynamic";

import type { AiCreationCatalog, AiCreationMediaMode } from "@pudans-dev/api-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Tabs } from "tdesign-react";

import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { clearRemixPreset, useRemixPreset } from "@/stores/_workspace/remix-preset-store";

import { consoleErrorMessage } from "../../../_console/composables/_errors";
import type {
    ComposerMediaMode,
    ComposerModelOption,
    ComposerSubmission,
    ComposerTemplatePreset,
} from "../../components/floating-chat-composer/composer-types";
import {
    normalizeComposerQuantity,
    normalizeComposerSettings,
} from "../../components/floating-chat-composer/composer-types";
import { creationModelLogicalId, creationParameterDefinitions } from "../../composables/_creation-parameters";
import { CreateFeed } from "./components/create-feed";
import {
    CREATE_CATEGORY_QUERY_KEY,
    CREATE_MEDIA_FILTERS,
    CREATE_SECTIONS,
    type CreateMediaFilter,
    type CreateSection,
    isCreateSection,
} from "./composables/_create";
import {
    CREATION_CATALOG_QUERY_KEY,
    CREATION_TASKS_QUERY_KEY,
    creationSettings,
    getCreationCatalog,
    resolveCreationOperation,
    startCreationGeneration,
} from "./composables/_generation";
import { listPublicCategories } from "./composables/_public-content";
import styles from "./styles/create-view.module.css";

const FloatingChatComposer = dynamic(
    () => import("../../components/floating-chat-composer").then((module) => module.FloatingChatComposer),
    {
        loading: () => <div aria-hidden className={styles.composerPlaceholder} />,
        ssr: false,
    },
);

const CREATION_MEDIA_MODES: readonly ("audio" | "image" | "video")[] = ["video", "image", "audio"];

function isCreationMediaMode(value: string): value is "audio" | "image" | "video" {
    return value === "image" || value === "video" || value === "audio";
}

function catalogModels(
    catalog: AiCreationCatalog | undefined,
): Partial<Record<ComposerMediaMode, readonly ComposerModelOption[]>> {
    const result: Partial<Record<ComposerMediaMode, readonly ComposerModelOption[]>> = {
        audio: [],
        image: [],
        video: [],
    };

    for (const mode of catalog?.mediaModes ?? []) {
        if (!mode.id || !isCreationMediaMode(mode.id)) {
            continue;
        }

        const mediaMode = mode.id;

        result[mediaMode] = (mode.models ?? []).flatMap((model) => {
            const logicalId = creationModelLogicalId(model);

            if (!model.id || !logicalId || model.enabled === false) {
                return [];
            }

            return [
                {
                    id: logicalId,
                    label: model.label?.trim() || model.logicalName?.trim() || logicalId,
                    model,
                    parameterKeys: creationParameterDefinitions(
                        model,
                        mediaMode === "audio" ? "podcast" : mediaMode,
                    ).map((parameter) => parameter.key),
                    provider: model.provider?.trim() || undefined,
                    requestId: model.id,
                    supportedModes: model.supportedModes ?? undefined,
                },
            ];
        });
    }

    return result;
}

function availableMediaModes(
    modesByMediaMode: Partial<Record<ComposerMediaMode, readonly ComposerModelOption[]>>,
    catalog: AiCreationCatalog | undefined,
): readonly ComposerMediaMode[] {
    const configured = new Set(
        (catalog?.mediaModes ?? []).flatMap((mode) => (mode.id && isCreationMediaMode(mode.id) ? [mode.id] : [])),
    );
    const available = CREATION_MEDIA_MODES.filter((mode) => (modesByMediaMode[mode]?.length ?? 0) > 0);

    if (available.length > 0) {
        return available;
    }

    const visible = CREATION_MEDIA_MODES.filter((mode) => configured.has(mode));

    return visible.length > 0 ? visible : CREATION_MEDIA_MODES;
}

export function CreateView() {
    const queryClient = useQueryClient();
    const [activeSection, setActiveSection] = useState<CreateSection>(CREATE_SECTIONS.discover);
    const [activeCategory, setActiveCategory] = useState<string | null>(null);
    const [activeMediaType, setActiveMediaType] = useState<CreateMediaFilter>("ALL");
    const [templatePreset, setTemplatePreset] = useState<ComposerTemplatePreset | null>(null);
    const remixPreset = useRemixPreset();
    const prompt = useMessagePrompt();
    const creationCatalog = useQuery({
        queryKey: CREATION_CATALOG_QUERY_KEY,
        queryFn: getCreationCatalog,
    });
    const categoryQuery = useQuery({
        enabled: activeSection === CREATE_SECTIONS.templates,
        queryFn: listPublicCategories,
        queryKey: CREATE_CATEGORY_QUERY_KEY,
    });
    const categories = useMemo(() => categoryQuery.data ?? [], [categoryQuery.data]);
    const categoryNotice = categoryQuery.isError
        ? `内容分类加载失败：${consoleErrorMessage(categoryQuery.error)}`
        : null;
    const catalog = creationCatalog.data;
    const catalogLoading = creationCatalog.isLoading;
    const modelsByMediaMode = useMemo(() => catalogModels(catalog), [catalog]);
    const mediaModes = useMemo(() => availableMediaModes(modelsByMediaMode, catalog), [catalog, modelsByMediaMode]);
    const modelCount = CREATION_MEDIA_MODES.reduce((count, mode) => count + (modelsByMediaMode[mode]?.length ?? 0), 0);
    const catalogNotice = creationCatalog.isError
        ? `创作目录加载失败：${consoleErrorMessage(creationCatalog.error)}`
        : !creationCatalog.isLoading && catalog && modelCount === 0
          ? "还没有可用的创作模型，请先在「AI 服务商」中启用模型并绑定渠道。"
          : null;
    const sectionTabs = [
        {
            label: "发现",
            value: CREATE_SECTIONS.discover,
        },
        {
            label: "AI 模板",
            value: CREATE_SECTIONS.templates,
        },
        {
            label: "创作活动",
            value: CREATE_SECTIONS.activities,
        },
    ];

    // 提交前按当前模型声明的参数收敛，避免发送未声明或越界的设置
    const normalizeSubmission = (submission: ComposerSubmission): ComposerSubmission => {
        const modelOption = modelsByMediaMode[submission.mediaMode]?.find(
            (option) => option.id === submission.modelId || option.requestId === submission.modelId,
        );

        if (!modelOption) {
            throw new Error("当前生成类型没有可用模型。");
        }

        return {
            ...submission,
            modelId: modelOption.id,
            parameterKeys: modelOption.parameterKeys ?? submission.parameterKeys,
            quantity: normalizeComposerQuantity(modelOption, submission.mediaMode, submission.quantity),
            requestId: modelOption.requestId ?? submission.requestId,
            settings: normalizeComposerSettings(
                submission.mediaMode,
                modelOption,
                submission.settings,
                submission.toolMode,
            ),
        };
    };

    const handleSend = async (submission: ComposerSubmission) => {
        try {
            const effectiveSubmission = normalizeSubmission(submission);

            if (effectiveSubmission.mediaMode === "audio" && !effectiveSubmission.audioSettings.voiceId?.trim()) {
                throw new Error("请先在音色库选择音色。");
            }

            const mode: AiCreationMediaMode | undefined = catalog?.mediaModes?.find(
                (item) => item.id === effectiveSubmission.mediaMode,
            );

            if (!mode) {
                throw new Error("当前工作区未配置该生成类型。");
            }

            const selectedModel = mode.models?.find(
                (model) =>
                    creationModelLogicalId(model) === effectiveSubmission.modelId ||
                    model.id === effectiveSubmission.modelId,
            );
            const operation = resolveCreationOperation(
                mode,
                effectiveSubmission.toolMode,
                effectiveSubmission.files.length > 0,
                selectedModel?.supportedModes,
            );

            if (!operation) {
                throw new Error("当前生成方式不在模型的可用操作范围内。");
            }

            const parameterKeys =
                effectiveSubmission.parameterKeys ??
                (selectedModel?.params ?? []).flatMap((parameter) =>
                    typeof parameter.key === "string" ? [parameter.key] : [],
                );
            await startCreationGeneration({
                files: effectiveSubmission.files,
                mediaMode: effectiveSubmission.mediaMode,
                modelId: effectiveSubmission.requestId ?? selectedModel?.id ?? effectiveSubmission.modelId,
                operation,
                prompt: effectiveSubmission.prompt,
                settings: creationSettings({
                    ...effectiveSubmission,
                    mediaMode: effectiveSubmission.mediaMode,
                    operation,
                    parameterKeys,
                    provider: selectedModel?.provider,
                }),
            });
            void queryClient.invalidateQueries({ queryKey: CREATION_TASKS_QUERY_KEY });
            prompt.success("生成任务已提交。");
        } catch (error) {
            const message = consoleErrorMessage(error, error instanceof Error ? error.message : undefined);

            prompt.error({
                content: message,
                title: "生成失败",
            });
            throw error;
        }
    };

    return (
        <section aria-labelledby="create-page-title" className={styles.page}>
            <h1 className="sr-only" id="create-page-title">
                创作
            </h1>
            <div className={styles.scroller}>
                <div className={styles.tabBar}>
                    <Tabs
                        list={sectionTabs}
                        onChange={(value) => {
                            const section = String(value);

                            if (isCreateSection(section)) {
                                setActiveSection(section);
                                setActiveCategory(null);
                                setActiveMediaType("ALL");
                            }
                        }}
                        value={activeSection}
                    />
                </div>
                {activeSection === CREATE_SECTIONS.discover ? (
                    <div aria-label="媒体类型" className={styles.filters} role="group">
                        {CREATE_MEDIA_FILTERS.map((filter) => (
                            <button
                                aria-pressed={activeMediaType === filter.key}
                                className={`${styles.filter} ${activeMediaType === filter.key ? styles.filterActive : ""}`}
                                key={filter.key}
                                onClick={() => setActiveMediaType(filter.key)}
                                type="button"
                            >
                                {filter.label}
                            </button>
                        ))}
                    </div>
                ) : null}
                {activeSection === CREATE_SECTIONS.templates && categories.length > 0 ? (
                    <div aria-label="内容分类" className={styles.filters} role="group">
                        <button
                            aria-pressed={activeCategory === null}
                            className={`${styles.filter} ${activeCategory === null ? styles.filterActive : ""}`}
                            onClick={() => setActiveCategory(null)}
                            type="button"
                        >
                            全部
                        </button>
                        {categories.map((category) => (
                            <button
                                aria-pressed={activeCategory === category.key}
                                className={`${styles.filter} ${activeCategory === category.key ? styles.filterActive : ""}`}
                                key={category.key}
                                onClick={() => setActiveCategory(category.key)}
                                type="button"
                            >
                                {category.label}
                            </button>
                        ))}
                    </div>
                ) : null}
                {activeSection === CREATE_SECTIONS.templates && categoryNotice ? (
                    <div className={styles.categoryNotice} role="status">
                        {categoryNotice}
                    </div>
                ) : null}
                <div className={styles.feed}>
                    <CreateFeed
                        category={activeCategory}
                        mediaType={activeMediaType}
                        modelsByMediaMode={modelsByMediaMode}
                        onUseTemplate={setTemplatePreset}
                        section={activeSection}
                    />
                </div>
            </div>

            <div className={styles.composerDock}>
                {catalogNotice ? (
                    <div className={styles.composerNotice} role="status">
                        {catalogNotice}
                    </div>
                ) : null}
                {catalogLoading ? (
                    <div aria-hidden className={styles.composerPlaceholder} />
                ) : (
                    <FloatingChatComposer
                        availableMediaModes={mediaModes}
                        defaultMediaMode={mediaModes[0]}
                        modelsByMediaMode={modelsByMediaMode}
                        modelsLoading={catalogLoading}
                        onSend={handleSend}
                        onTemplatePresetApplied={clearRemixPreset}
                        placeholderOverride={
                            activeSection === CREATE_SECTIONS.activities ? "分享你对活动的想法..." : undefined
                        }
                        templatePreset={remixPreset ?? templatePreset}
                    />
                )}
            </div>
        </section>
    );
}
