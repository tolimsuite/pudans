"use client";

import { useMemo, useState } from "react";

import dynamic from "next/dynamic";

import type { AiCreationCatalog, AiCreationMediaMode } from "@pudans-dev/api-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Tabs } from "tdesign-react";

import { DEMO_GENERATION_TASKS } from "@/demo/_demo-console-data";
import { DEMO_CREATION_CATALOG, type DemoCreationSubmission, createDemoCreationItem } from "@/demo/_demo-create-data";
import { isDemoMode, isDemoPreview } from "@/demo/_demo-mode";
import { findModel, findModelByLogicalName, normalizeFeatureParams } from "@/demo/_demo-model-registry";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { addDemoGeneratedWork, useDemoTemplates, useDemoWorks } from "@/stores/_workspace/demo-works-store";
import { clearRemixPreset, useRemixPreset } from "@/stores/_workspace/remix-preset-store";

import { consoleErrorMessage } from "../../../_console/composables/_errors";
import type {
    ComposerMediaMode,
    ComposerModelOption,
    ComposerSubmission,
    ComposerTemplatePreset,
} from "../../components/floating-chat-composer/composer-types";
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
    creationModelLabel,
    creationModelLogicalId,
    creationModelPosition,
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
        const capabilityKind = mediaMode === "audio" ? "tts" : mediaMode;

        result[mediaMode] = (mode.models ?? [])
            .flatMap((model) => {
                const logicalId = creationModelLogicalId(model);
                const position = creationModelPosition(mediaMode, logicalId);

                if (!model.id || !logicalId || position === undefined) {
                    return [];
                }

                return [
                    {
                        position,
                        option: {
                            capability: findModelByLogicalName(logicalId, capabilityKind),
                            id: logicalId,
                            label: creationModelLabel(
                                mediaMode,
                                logicalId,
                                model.label || model.logicalName || model.id,
                            ),
                            parameterKeys: (model.params ?? []).flatMap((parameter) =>
                                typeof parameter.key === "string" ? [parameter.key] : [],
                            ),
                            provider: model.provider?.trim() || undefined,
                            requestId: model.id,
                            supportedModes: model.supportedModes ?? undefined,
                        },
                    },
                ];
            })
            .sort((left, right) => left.position - right.position)
            .map(({ option }) => option);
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
    const demo = isDemoMode() || isDemoPreview();
    const [activeSection, setActiveSection] = useState<CreateSection>(CREATE_SECTIONS.discover);
    const [activeCategory, setActiveCategory] = useState<string | null>(null);
    const [activeMediaType, setActiveMediaType] = useState<CreateMediaFilter>("ALL");
    const demoWorks = useDemoWorks();
    const demoTemplates = useDemoTemplates();
    const [templatePreset, setTemplatePreset] = useState<ComposerTemplatePreset | null>(null);
    const remixPreset = useRemixPreset();
    const prompt = useMessagePrompt();
    const creationCatalog = useQuery({
        enabled: !demo,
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
    const catalog = demo ? DEMO_CREATION_CATALOG : creationCatalog.data;
    const catalogLoading = !demo && creationCatalog.isLoading;
    const modelsByMediaMode = useMemo(() => catalogModels(catalog), [catalog]);
    const mediaModes = useMemo(() => availableMediaModes(modelsByMediaMode, catalog), [catalog, modelsByMediaMode]);
    const modelCount = CREATION_MEDIA_MODES.reduce((count, mode) => count + (modelsByMediaMode[mode]?.length ?? 0), 0);
    const catalogNotice = demo
        ? null
        : creationCatalog.isError
          ? `创作目录加载失败：${consoleErrorMessage(creationCatalog.error)}`
          : !creationCatalog.isLoading && creationCatalog.data && modelCount === 0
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

    // 已知模型统一收敛参数边界，未知模型保留服务端原值
    const normalizeSubmission = (submission: ComposerSubmission): ComposerSubmission => {
        if (submission.mediaMode === "audio") {
            return submission;
        }

        const modelOption = modelsByMediaMode[submission.mediaMode]?.find(
            (option) => option.id === submission.modelId || option.requestId === submission.modelId,
        );
        const logicalModelId = modelOption?.id ?? submission.modelId;

        if (!findModel(logicalModelId, submission.mediaMode)) {
            return { ...submission, modelId: logicalModelId };
        }

        const params = normalizeFeatureParams(submission.mediaMode, {
            duration: `${submission.settings.duration}s`,
            model: logicalModelId,
            quantity: submission.quantity,
            ratio: submission.settings.ratio,
            resolution: submission.settings.resolution,
        });
        const duration = Number.parseInt(params.duration ?? "", 10);

        return {
            ...submission,
            modelId: params.model ?? logicalModelId,
            parameterKeys: modelOption?.parameterKeys ?? submission.parameterKeys,
            quantity: params.quantity ?? 1,
            requestId: modelOption?.requestId ?? submission.requestId,
            settings: {
                ...submission.settings,
                duration: Number.isFinite(duration) ? duration : submission.settings.duration,
                ratio: params.ratio ?? submission.settings.ratio,
                resolution: params.resolution ?? submission.settings.resolution,
            },
        };
    };

    const handleSend = async (submission: ComposerSubmission) => {
        const effectiveSubmission = normalizeSubmission(submission);

        if (demo) {
            const created = createDemoCreationItem({
                durationSeconds: effectiveSubmission.settings.duration,
                mediaMode: effectiveSubmission.mediaMode,
                modelId: effectiveSubmission.modelId,
                prompt: effectiveSubmission.prompt,
                ratio: effectiveSubmission.settings.ratio,
                resolution: effectiveSubmission.settings.resolution,
            } satisfies DemoCreationSubmission);

            addDemoGeneratedWork(created);
            setActiveCategory(null);
            setActiveMediaType("ALL");
            setActiveSection(CREATE_SECTIONS.discover);
            prompt.success("生成完成，新作品已加入发现页。");
            return;
        }

        try {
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
                        extraTemplates={demo ? demoTemplates : undefined}
                        mediaType={activeMediaType}
                        modelsByMediaMode={modelsByMediaMode}
                        onUseTemplate={setTemplatePreset}
                        publishable={demo}
                        section={activeSection}
                        showcaseItems={demo ? demoWorks : undefined}
                        showcaseTasks={demo ? DEMO_GENERATION_TASKS : undefined}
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
