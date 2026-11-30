"use client";

import { useEffect, useRef, useState } from "react";

import Image from "next/image";

import { Alert, Button, Card, Dialog, Drawer, Form, Progress, Select, Tag, Textarea, Upload } from "tdesign-react";
import type { UploadFile } from "tdesign-react";

import { DEMO_AUDIO_URL, DEMO_VIDEO_URL } from "@/demo/_demo-media";
import { DemoBadge } from "@/demo/components/demo-badge";

import { type AiTool, type AiToolParameter, type AiToolReferenceKind } from "../composables/_ai-tool-catalog";
import {
    currentModel,
    normalizeParameterValues,
    parameterDefaults,
    parameterOptions,
    parameterSummary,
} from "../composables/_ai-tool-parameters";
import styles from "../styles/ai-tools.module.css";
import { AiToolBadge } from "./ai-tool-badge";

const { FormItem } = Form;

const MAX_PROGRESS = 100;
const PROGRESS_INTERVAL_MS = 240;
const PROGRESS_MIN_STEP = 4;
const PROGRESS_MAX_STEP = 8;

type GenerationPhase = "completed" | "generating" | "idle";
type UploadReferenceKind = Exclude<AiToolReferenceKind, "none">;

const RESULT_KIND_LABEL: Record<AiTool["resultKind"], string> = {
    audio: "音频",
    image: "图片",
    prompt: "文本",
    video: "视频",
};

const REFERENCE_ACCEPT: Record<UploadReferenceKind, string> = {
    image: "image/*",
    "image-video": "image/*,video/*",
    video: "video/*",
};

const REFERENCE_LABEL: Record<UploadReferenceKind, string> = {
    image: "选择参考图片",
    "image-video": "选择参考图片或视频",
    video: "选择参考视频",
};

type AiToolDrawerProps = {
    onClose: () => void;
    tool: AiTool;
};

function demoPrompt(tool: AiTool, promptText: string): string {
    return promptText.trim() || tool.demoPrompt || `${tool.title} 示例提示词`;
}

function buildDemoPromptResult(tool: AiTool, prompt: string, parameters: Record<string, string>): string {
    return [
        `【${tool.title} · 演示结果（非真实生成）】`,
        "",
        prompt,
        "",
        parameterSummary(tool, parameters),
        "",
        "以上内容由本地演示逻辑生成，仅用于展示操作流程，不代表真实模型分析。",
    ].join("\n");
}

export function AiToolDrawer({ onClose, tool }: AiToolDrawerProps) {
    const [promptText, setPromptText] = useState(tool.demoPrompt ?? "");
    const [referenceName, setReferenceName] = useState<string>();
    const [uploadVersion, setUploadVersion] = useState(0);
    const [parameters, setParameters] = useState<Record<string, string>>(() => parameterDefaults(tool));
    const [phase, setPhase] = useState<GenerationPhase>("idle");
    const [progress, setProgress] = useState(0);
    const [resultPrompt, setResultPrompt] = useState("");
    const [resultSummary, setResultSummary] = useState("");
    const [successVisible, setSuccessVisible] = useState(false);
    const progressRef = useRef(0);
    const progressPanelRef = useRef<HTMLDivElement>(null);
    const generating = phase === "generating";
    const completed = phase === "completed";
    const stageWidth = MAX_PROGRESS / tool.stages.length;
    const activeStageIndex = Math.min(tool.stages.length - 1, Math.floor(progress / stageWidth));
    const activeModel = currentModel(tool, parameters);
    const videoTool = tool.parameters.some((parameter) => parameter.modelKind === "video");

    useEffect(() => {
        if (phase !== "generating") {
            return;
        }

        const timer = window.setInterval(() => {
            const nextProgress = Math.min(
                MAX_PROGRESS,
                progressRef.current +
                    PROGRESS_MIN_STEP +
                    Math.floor(Math.random() * (PROGRESS_MAX_STEP - PROGRESS_MIN_STEP + 1)),
            );
            progressRef.current = nextProgress;
            setProgress(nextProgress);

            if (nextProgress >= MAX_PROGRESS) {
                window.clearInterval(timer);
                setPhase("completed");
                setSuccessVisible(true);
            }
        }, PROGRESS_INTERVAL_MS);

        return () => window.clearInterval(timer);
    }, [phase]);

    useEffect(() => {
        if (phase === "generating") {
            progressPanelRef.current?.scrollIntoView({ block: "nearest" });
        }
    }, [phase]);

    const startGeneration = () => {
        const prompt = demoPrompt(tool, promptText);
        const normalizedParameters = normalizeParameterValues(tool, parameters);

        progressRef.current = 0;
        setProgress(0);
        setParameters(normalizedParameters);
        setResultSummary(parameterSummary(tool, normalizedParameters));
        setResultPrompt(tool.resultKind === "prompt" ? buildDemoPromptResult(tool, prompt, normalizedParameters) : "");
        setSuccessVisible(false);
        setPhase("generating");
    };

    const updateParameter = (parameter: AiToolParameter, value: string | number | boolean) => {
        setParameters((current) => normalizeParameterValues(tool, { ...current, [parameter.key]: String(value) }));
    };

    const removeReference = () => {
        setReferenceName(undefined);
        setUploadVersion((current) => current + 1);
    };

    const closeDrawer = () => {
        if (!generating) {
            onClose();
        }
    };

    return (
        <>
            <Drawer
                attach="body"
                className={styles.toolDrawer}
                closeBtn={!generating}
                closeOnEscKeydown={!generating}
                closeOnOverlayClick={!generating}
                destroyOnClose
                footer={
                    <div className={styles.drawerFooter}>
                        <div className={styles.drawerFooterNote}>
                            <Tag size="small" theme="warning" variant="light">
                                模拟生成
                            </Tag>
                            <span className={styles.drawerFooterHint}>{tool.safetyNote}，全程不会产生真实扣费</span>
                        </div>
                        <div className={styles.drawerFooterActions}>
                            <Button disabled={generating} onClick={closeDrawer} variant="outline">
                                关闭
                            </Button>
                            <Button
                                disabled={generating}
                                loading={generating}
                                onClick={startGeneration}
                                theme="primary"
                            >
                                {generating ? "生成中..." : completed ? "再次生成" : "开始生成"}
                            </Button>
                        </div>
                    </div>
                }
                header={
                    <div className={styles.drawerHeader}>
                        <span className={styles.drawerHeaderCover}>
                            <Image alt="" fill sizes="44px" src={tool.cover} unoptimized />
                        </span>
                        <div className={styles.drawerHeaderText}>
                            <div className={styles.drawerHeaderTitleRow}>
                                <span className={styles.drawerHeaderTitle}>{tool.title}</span>
                                <DemoBadge />
                            </div>
                            <div className={styles.drawerHeaderMeta}>
                                <Tag size="small" variant="light-outline">
                                    {tool.category}
                                </Tag>
                                <span className={styles.drawerHeaderDescription}>{tool.description}</span>
                            </div>
                        </div>
                    </div>
                }
                onClose={closeDrawer}
                size="min(1180px, 100vw)"
                visible
            >
                <div className={styles.drawerBody}>
                    <div className={styles.previewColumn}>
                        <Card
                            bordered={false}
                            bodyClassName={styles.previewCardBody}
                            className={styles.previewCard}
                            cover={
                                <div className={styles.previewCover}>
                                    <Image
                                        alt={`${tool.title} 高保真预览`}
                                        className={styles.previewCoverImage}
                                        fill
                                        sizes="(max-width: 1023px) 100vw, 520px"
                                        src={tool.cover}
                                        unoptimized
                                    />
                                    <span aria-hidden className={styles.previewScrim} />
                                    {tool.badge ? (
                                        <AiToolBadge badge={tool.badge} className={styles.previewBadge} />
                                    ) : null}
                                </div>
                            }
                        >
                            <div className={styles.previewInfo}>
                                <div className={styles.previewTitleRow}>
                                    <span className={styles.previewTitle}>{tool.title}</span>
                                    <DemoBadge />
                                </div>
                                <span className={styles.previewDescription}>{tool.description}</span>
                                <div className={styles.previewTags}>
                                    <Tag size="small" variant="light-outline">
                                        {RESULT_KIND_LABEL[tool.resultKind]}
                                    </Tag>
                                    <Tag size="small" theme="warning" variant="light">
                                        {tool.safetyNote}
                                    </Tag>
                                </div>
                                <Alert
                                    message="演示模式：仅模拟生成流程，不会调用真实模型，也不会上传本地文件。"
                                    theme="info"
                                />
                            </div>
                        </Card>
                    </div>

                    <div className={styles.formColumn}>
                        <Alert
                            message={`防扣费保护：${tool.safetyNote}；未调整参数时自动使用低成本默认配置，全程模拟不产生扣费。`}
                            theme="warning"
                        />

                        {phase !== "idle" ? (
                            <div aria-live="polite" ref={progressPanelRef}>
                                <Card bordered className={styles.progressCard}>
                                    <div className={styles.progressHeader}>
                                        <span className={styles.progressTitle}>
                                            {completed ? "演示生成完成" : "正在生成演示结果"}
                                        </span>
                                        <Tag size="small" theme={completed ? "success" : "primary"} variant="light">
                                            {progress}%
                                        </Tag>
                                    </div>
                                    <Progress
                                        label={false}
                                        percentage={progress}
                                        status={completed ? "success" : "active"}
                                        theme="line"
                                    />
                                    <div className={styles.stages}>
                                        {tool.stages.map((stage, index) => {
                                            const stageProgress = (index + 1) * stageWidth;
                                            const stageComplete = completed || progress >= stageProgress;
                                            const stageActive = !stageComplete && index === activeStageIndex;

                                            return (
                                                <div
                                                    className={`${styles.stage} ${
                                                        stageComplete ? styles.stageComplete : ""
                                                    } ${stageActive ? styles.stageActive : ""}`}
                                                    key={stage}
                                                >
                                                    <span aria-hidden className={styles.stageDot} />
                                                    <span>{stage}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </Card>
                            </div>
                        ) : null}

                        {completed ? (
                            <Card
                                bordered
                                bodyClassName={styles.resultBody}
                                className={styles.resultCard}
                                header={
                                    <div className={styles.resultHeader}>
                                        <span className={styles.resultTitle}>生成结果</span>
                                        <Tag size="small" theme="warning" variant="light">
                                            非真实生成
                                        </Tag>
                                    </div>
                                }
                            >
                                <div className={styles.result} role="status">
                                    {tool.resultKind === "image" ? (
                                        <span className={styles.resultImageFrame}>
                                            <Image
                                                alt={`${tool.title} 演示结果`}
                                                className={styles.resultImage}
                                                fill
                                                sizes="(max-width: 760px) 100vw, 600px"
                                                src={tool.cover}
                                                unoptimized
                                            />
                                        </span>
                                    ) : null}
                                    {tool.resultKind === "video" ? (
                                        <video
                                            className={styles.resultMedia}
                                            controls
                                            poster={tool.cover}
                                            preload="metadata"
                                            src={DEMO_VIDEO_URL}
                                        />
                                    ) : null}
                                    {tool.resultKind === "audio" ? (
                                        <audio
                                            className={styles.resultAudio}
                                            controls
                                            preload="metadata"
                                            src={DEMO_AUDIO_URL}
                                        />
                                    ) : null}
                                    {tool.resultKind === "prompt" ? (
                                        <pre className={styles.resultPrompt}>{resultPrompt}</pre>
                                    ) : null}
                                    <span className={styles.resultMeta}>参数：{resultSummary}</span>
                                    <span className={styles.resultNote}>
                                        此结果由本地演示逻辑模拟，未调用真实模型，也未生成或上传任何文件。
                                        {referenceName ? ` 已选择本地素材“${referenceName}”，但未读取或上传。` : ""}
                                    </span>
                                </div>
                            </Card>
                        ) : null}

                        <Card
                            bordered
                            bodyClassName={styles.formCardBody}
                            className={styles.formCard}
                            header={
                                <div className={styles.formCardHeader}>
                                    <span className={styles.formCardTitle}>生成配置</span>
                                    <Tag size="small" variant="outline">
                                        演示表单
                                    </Tag>
                                </div>
                            }
                        >
                            <Form colon={false} labelAlign="top" layout="vertical">
                                <FormItem
                                    help="留空时将使用本地示例提示词，全程不会发送到服务器。"
                                    label={tool.promptLabel}
                                >
                                    <div className={styles.formControl}>
                                        <Textarea
                                            autosize={{ maxRows: 5, minRows: 3 }}
                                            disabled={generating}
                                            maxlength={500}
                                            onChange={(value) => setPromptText(value)}
                                            placeholder={tool.promptPlaceholder}
                                            value={promptText}
                                        />
                                    </div>
                                </FormItem>

                                {tool.referenceKind !== "none" ? (
                                    <FormItem help="选择文件只会读取文件名，不会上传。" label="参考素材（可选）">
                                        <div className={styles.uploadRow}>
                                            <Upload
                                                accept={REFERENCE_ACCEPT[tool.referenceKind]}
                                                autoUpload={false}
                                                beforeUpload={(file: UploadFile) => {
                                                    setReferenceName(file.name);
                                                    return false;
                                                }}
                                                disabled={generating}
                                                key={uploadVersion}
                                                max={1}
                                                theme="custom"
                                            >
                                                <Button disabled={generating} variant="outline">
                                                    {referenceName ? "重新选择" : REFERENCE_LABEL[tool.referenceKind]}
                                                </Button>
                                            </Upload>
                                            {referenceName ? (
                                                <>
                                                    <span className={styles.referenceName} title={referenceName}>
                                                        {referenceName}
                                                    </span>
                                                    <Tag size="small" theme="warning" variant="light">
                                                        仅本地选择，未上传
                                                    </Tag>
                                                    <Button
                                                        disabled={generating}
                                                        onClick={removeReference}
                                                        size="small"
                                                        variant="text"
                                                    >
                                                        移除
                                                    </Button>
                                                </>
                                            ) : null}
                                        </div>
                                    </FormItem>
                                ) : null}

                                <div className={styles.formSection}>
                                    <div className={styles.formSectionHeader}>
                                        <span className={styles.formSectionTitle}>工具参数</span>
                                        {videoTool ? (
                                            <Tag size="small" theme="warning" variant="light">
                                                保底 720P · 4 秒
                                            </Tag>
                                        ) : null}
                                    </div>
                                    <div className={styles.parameterGrid}>
                                        {tool.parameters.map((parameter) => {
                                            const options = parameterOptions(parameter, activeModel);
                                            const value = parameters[parameter.key] || parameter.defaultValue;

                                            return (
                                                <FormItem
                                                    className={styles.parameterItem}
                                                    key={parameter.key}
                                                    label={parameter.label}
                                                >
                                                    <div className={styles.formControl}>
                                                        <Select
                                                            disabled={generating}
                                                            onChange={(nextValue) =>
                                                                updateParameter(parameter, String(nextValue))
                                                            }
                                                            options={options.map((option) => ({
                                                                label: option.label,
                                                                value: option.value,
                                                            }))}
                                                            value={value}
                                                            valueType="value"
                                                        />
                                                    </div>
                                                </FormItem>
                                            );
                                        })}
                                    </div>
                                </div>
                            </Form>
                        </Card>
                    </div>
                </div>
            </Drawer>

            <Dialog
                cancelBtn={null}
                closeBtn
                confirmBtn="完成"
                header="生成成功"
                onClose={() => setSuccessVisible(false)}
                onConfirm={() => setSuccessVisible(false)}
                theme="success"
                visible={successVisible}
            >
                <div className={styles.successDialog}>
                    <div className={styles.successHeader}>
                        <span className={styles.successTitle}>{tool.title}</span>
                        <Tag size="small" theme="warning" variant="light">
                            非真实生成
                        </Tag>
                    </div>
                    <span className={styles.successText}>演示生成流程已完成，未调用真实模型，不会产生真实扣费。</span>
                    <span className={styles.successMeta}>参数：{resultSummary}</span>
                    <Alert message="本次结果由本地演示逻辑模拟，所含素材仅用于界面展示。" theme="info" />
                </div>
            </Dialog>
        </>
    );
}
