"use client";

import { AudioLines, Check, CircleCheck, FileText, LoaderCircle, Play, Sparkles } from "lucide-react";

import {
    SIMULATED_COMPOSER_RESULT_COPY,
    SIMULATED_COMPOSER_STEPS,
    SIMULATED_COMPOSER_TRANSCRIPT,
    SIMULATED_COMPOSER_WRITING_RESULT,
} from "@/demo/_demo-composer-data";
import { modelLabelOf } from "@/demo/_demo-model-registry";

import { ChatInputFeatureIcon } from "../../../components/ai-chat-composer/chat-input-feature-icon";
import type { AiChatComposerCapsule, AiChatComposerFeatureParams } from "../../../components/ai-chat-composer/chat-input-types";
import styles from "../styles/dans.module.css";
import { DansParamChips } from "./dans-param-chips";

export type DansMockTurn = {
    capsule: AiChatComposerCapsule;
    durationMs: number;
    id: string;
    params: AiChatComposerFeatureParams;
    progress: number;
    prompt: string;
    recordingSeconds: number | null;
    skills: AiChatComposerCapsule[];
    startedAt: number;
    status: "done" | "running";
};

type DansMockThreadProps = {
    turns: DansMockTurn[];
};

function videoBadge(duration?: string): string {
    const seconds = Number.parseInt(duration ?? "5", 10);

    return `00:${String(Number.isFinite(seconds) ? seconds : 5).padStart(2, "0")}`;
}

function MockArtwork({ duration, ratio, variant }: { duration?: string; ratio?: string; variant: "image" | "video" }) {
    return (
        <div
            className={styles.mockArtwork}
            data-ratio={ratio}
            data-variant={variant}
            style={ratio ? { aspectRatio: ratio.replace(":", " / ") } : undefined}
        >
            <svg aria-hidden preserveAspectRatio="xMidYMid slice" viewBox="0 0 900 620">
                <rect fill="#08112d" height="620" width="900" />
                <circle cx="715" cy="130" fill="#2d5bff" opacity="0.72" r="250" />
                <circle cx="160" cy="560" fill="#7c3aed" opacity="0.54" r="290" />
                <circle cx="770" cy="132" fill="#ffcf86" opacity="0.9" r="74" />
                <path d="M0 470 160 300 300 430 420 250 580 410 690 310 900 470V620H0Z" fill="#101c42" opacity="0.95" />
                <path d="M0 520 190 390 330 500 490 340 660 500 790 410 900 500V620H0Z" fill="#17366d" opacity="0.82" />
                <path d="M60 555H840" stroke="#8bb2ff" strokeDasharray="5 12" strokeOpacity="0.42" strokeWidth="2" />
                <path
                    d="M520 140C585 66 690 70 760 130"
                    fill="none"
                    stroke="#f9d9a1"
                    strokeOpacity="0.7"
                    strokeWidth="2"
                />
                <g fill="#fff" opacity="0.7">
                    <circle cx="150" cy="115" r="2.5" />
                    <circle cx="234" cy="74" r="1.7" />
                    <circle cx="360" cy="155" r="2.2" />
                    <circle cx="593" cy="72" r="2" />
                    <circle cx="800" cy="230" r="1.8" />
                    <circle cx="678" cy="188" r="2.6" />
                </g>
            </svg>
            <span className={styles.mockArtworkWordmark}>DANS / VISUAL LAB</span>
            {variant === "video" ? (
                <>
                    <span className={styles.mockPlay}>
                        <Play fill="currentColor" size={24} strokeWidth={0} />
                    </span>
                    <span className={styles.mockVideoBadge}>{videoBadge(duration)}</span>
                    <span className={styles.mockVideoTimeline}>
                        <span />
                    </span>
                </>
            ) : null}
        </div>
    );
}

function ProgressCard({ progress }: { progress: number }) {
    const stepIndex = Math.min(SIMULATED_COMPOSER_STEPS.length - 1, Math.floor(progress / 25));

    return (
        <div className={styles.mockProgress} data-testid="dans-ppt-progress">
            <div className={styles.mockProgressHeader}>
                <span className={styles.mockProgressIcon}>
                    <LoaderCircle size={17} strokeWidth={2} />
                </span>
                <div className={styles.mockProgressCopy}>
                    <strong>正在生成演示文稿</strong>
                    <span>{SIMULATED_COMPOSER_STEPS[stepIndex]}</span>
                </div>
                <span className={styles.mockProgressValue}>{Math.min(100, Math.round(progress))}%</span>
            </div>
            <span className={styles.mockProgressTrack}>
                <span className={styles.mockProgressBar} style={{ width: `${Math.min(100, progress)}%` }} />
            </span>
            <div className={styles.mockSlideStrip}>
                <span />
                <span />
                <span />
                <span />
            </div>
        </div>
    );
}

function FileResult({ turn }: { turn: DansMockTurn }) {
    const copy = SIMULATED_COMPOSER_RESULT_COPY[turn.capsule.kind];

    return (
        <div className={styles.mockFileCard}>
            <span className={styles.mockFileIcon} data-kind={turn.capsule.kind}>
                <ChatInputFeatureIcon kind={turn.capsule.kind} size={23} strokeWidth={1.7} />
            </span>
            <div className={styles.mockFileCopy}>
                <strong>{copy.fileName}</strong>
                <span>{copy.fileMeta}</span>
            </div>
            <span className={styles.mockFileStatus}>
                <Check size={13} strokeWidth={2.4} />
                可查看
            </span>
        </div>
    );
}

function GenericResult({ turn }: { turn: DansMockTurn }) {
    const copy = SIMULATED_COMPOSER_RESULT_COPY[turn.capsule.kind];

    return (
        <div className={styles.mockGenericResult}>
            <span className={styles.mockGenericIcon}>
                <ChatInputFeatureIcon kind={turn.capsule.kind} size={23} strokeWidth={1.7} />
            </span>
            <div className={styles.mockGenericCopy}>
                <strong>{copy.fileName ?? turn.capsule.label}</strong>
                <p>{copy.description}</p>
                {copy.fileMeta ? <span>{copy.fileMeta}</span> : null}
            </div>
        </div>
    );
}

function FinishedResult({ turn }: { turn: DansMockTurn }) {
    const copy = SIMULATED_COMPOSER_RESULT_COPY[turn.capsule.kind];

    if (turn.capsule.kind === "image" || turn.capsule.kind === "video") {
        const meta =
            turn.capsule.kind === "video"
                ? [turn.params.resolution, "MP4", turn.params.duration].filter(Boolean).join(" · ")
                : [turn.params.resolution, "PNG", turn.params.quantity ? `${turn.params.quantity} 张` : null]
                      .filter(Boolean)
                      .join(" · ");

        return (
            <>
                <MockArtwork duration={turn.params.duration} ratio={turn.params.ratio} variant={turn.capsule.kind} />
                <div className={styles.mockResultMeta}>
                    <span>{modelLabelOf(turn.params.model)}</span>
                    <span>{turn.params.ratio}</span>
                    <span>{meta}</span>
                </div>
            </>
        );
    }

    if (turn.capsule.kind === "ppt") {
        return <FileResult turn={turn} />;
    }

    if (turn.capsule.kind === "writing") {
        return (
            <div className={styles.mockWriting}>
                <strong>{copy.fileName}</strong>
                {SIMULATED_COMPOSER_WRITING_RESULT.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                ))}
            </div>
        );
    }

    if (turn.capsule.kind === "transcription") {
        return (
            <div className={styles.mockTranscript}>
                <p>{SIMULATED_COMPOSER_TRANSCRIPT}</p>
                <span>{turn.recordingSeconds === null ? "模拟录音已完成" : "模拟录音整理完成"}</span>
            </div>
        );
    }

    if (turn.capsule.kind === "podcast" || turn.capsule.kind === "music-generation") {
        return (
            <div className={styles.mockAudio}>
                <span className={styles.mockAudioCover}>
                    <AudioLines size={25} strokeWidth={1.7} />
                </span>
                <div className={styles.mockAudioBody}>
                    <strong>{copy.fileName}</strong>
                    <span>{turn.params.voice ? `${turn.params.voice} · 演示音频` : "演示音频 · 30 秒"}</span>
                    <audio controls preload="none" src="/demo/demo-tone.wav" />
                </div>
            </div>
        );
    }

    if (
        turn.capsule.kind === "ai-table" ||
        turn.capsule.kind === "bitable" ||
        turn.capsule.kind === "board" ||
        turn.capsule.kind === "cloud-docs" ||
        turn.capsule.kind === "knowledge-base" ||
        turn.capsule.kind === "markdown-notes" ||
        turn.capsule.kind === "meetings" ||
        turn.capsule.kind === "tasks"
    ) {
        return <FileResult turn={turn} />;
    }

    return <GenericResult turn={turn} />;
}

function RunningResult({ turn }: { turn: DansMockTurn }) {
    if (turn.capsule.kind === "ppt") {
        return <ProgressCard progress={turn.progress} />;
    }

    return (
        <div className={styles.mockRunning}>
            <span className={styles.mockRunningIcon}>
                <LoaderCircle size={18} strokeWidth={2} />
            </span>
            <div>
                <strong>正在生成{turn.capsule.label}</strong>
                <span>已锁定模型与参数，正在创建演示结果…</span>
            </div>
        </div>
    );
}

export function DansMockThread({ turns }: DansMockThreadProps) {
    return (
        <div className={styles.mockThread} data-testid="dans-mock-thread">
            {turns.map((turn) => {
                const copy = SIMULATED_COMPOSER_RESULT_COPY[turn.capsule.kind];
                const finished = turn.status === "done";

                return (
                    <article className={styles.mockTurn} data-result-kind={turn.capsule.kind} key={turn.id}>
                        <div className={styles.mockUserRow}>
                            <div className={styles.mockUserBubble}>
                                <div className={styles.mockUserSkillList}>
                                    {turn.skills.map((skill) => (
                                        <span className={styles.mockUserCapsule} key={skill.id}>
                                            <ChatInputFeatureIcon kind={skill.kind} size={14} strokeWidth={1.8} />
                                            {skill.label}
                                        </span>
                                    ))}
                                </div>
                                <p>{turn.prompt}</p>
                                <DansParamChips params={turn.params} recordingSeconds={turn.recordingSeconds} />
                            </div>
                        </div>

                        <div className={styles.mockAssistantRow}>
                            <span className={styles.mockAssistantAvatar}>
                                <Sparkles size={16} strokeWidth={1.8} />
                            </span>
                            <div className={styles.mockResult}>
                                <div className={styles.mockResultHeader}>
                                    <div className={styles.mockResultHeading}>
                                        <span className={styles.mockDemoBadge}>演示结果</span>
                                        <strong>{finished ? copy.title : `正在生成${turn.capsule.label}`}</strong>
                                    </div>
                                    <span className={styles.mockResultState} data-done={finished}>
                                        {finished ? (
                                            <>
                                                <CircleCheck size={14} strokeWidth={2} />
                                                已完成
                                            </>
                                        ) : (
                                            <>
                                                <LoaderCircle size={14} strokeWidth={2} />
                                                生成中
                                            </>
                                        )}
                                    </span>
                                </div>
                                <p className={styles.mockResultDescription}>{copy.description}</p>
                                {finished ? <FinishedResult turn={turn} /> : <RunningResult turn={turn} />}
                                {finished ? (
                                    <div className={styles.mockResultFooter}>
                                        <FileText size={14} strokeWidth={1.8} />
                                        结果仅用于演示交互，参数已记录到本次生成任务。
                                    </div>
                                ) : null}
                            </div>
                        </div>
                    </article>
                );
            })}
        </div>
    );
}
