"use client";

import { ScanIcon } from "tdesign-icons-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";

import { CognitionCanvas } from "./components/cognition-canvas";
import { FloatingUnderstandingAssistant } from "./components/floating-understanding-assistant";
import {
    type UnderstandingEngineState,
    type UnderstandingEngineTone,
    toUnderstandingDimensions,
    toUnderstandingEngineState,
    useUnderstandingMapQuery,
    useUnderstandingStatusQuery,
} from "./composables/_understanding";
import styles from "./styles/deep-understanding.module.css";

const ENGINE_TONE_CLASSES: Record<UnderstandingEngineTone, string> = {
    error: styles.engineStatusError,
    idle: styles.engineStatusIdle,
    ready: styles.engineStatusReady,
    warning: styles.engineStatusWarning,
};

// 状态探测失败只降级提示，不阻断画布，地图数据仍可独立展示。
export function DeepUnderstandingView() {
    const mapQuery = useUnderstandingMapQuery();
    const statusQuery = useUnderstandingStatusQuery();
    const dimensions = toUnderstandingDimensions(mapQuery.data);
    const engineState: UnderstandingEngineState = statusQuery.isPending
        ? {
              detail: "正在探测记忆抽取与向量检索配置。",
              label: "正在探测理解能力",
              tone: "idle",
          }
        : statusQuery.isError
          ? {
                detail: consoleErrorMessage(statusQuery.error, "理解能力状态读取失败，请稍后重试。"),
                label: "理解能力状态读取失败",
                tone: "error",
            }
          : toUnderstandingEngineState(statusQuery.data);
    const engineLabel = `理解引擎：${engineState.label}${engineState.detail ? `。${engineState.detail}` : ""}`;

    return (
        <section aria-labelledby="deep-understanding-page-title" className={styles.page}>
            <div className={styles.scroller}>
                <div className={styles.content}>
                    <header className={styles.hero}>
                        <div className={styles.heroCopy}>
                            <span className={styles.eyebrow}>DANS · COGNITIVE LAYER</span>
                            <div className={styles.titleRow}>
                                <h1 className={styles.title} id="deep-understanding-page-title">
                                    深度理解
                                </h1>
                                <span className={styles.hubTag}>认知中枢</span>
                            </div>
                            <p className={styles.description}>让 DANS 不只看见内容，也理解你的意图、偏好与长期目标。</p>
                        </div>
                        <div
                            aria-busy={statusQuery.isPending}
                            aria-label={engineLabel}
                            className={`${styles.engineStatus} ${ENGINE_TONE_CLASSES[engineState.tone]}`}
                            role="status"
                            title={engineState.detail}
                        >
                            <span className={styles.engineGlyph}>
                                <ScanIcon size={18} />
                            </span>
                            <span className={styles.engineCopy}>
                                <strong>理解引擎</strong>
                                <small>{engineState.label}</small>
                            </span>
                            <span aria-hidden className={styles.engineSignal} />
                        </div>
                    </header>

                    <div className={styles.workspace}>
                        <CognitionCanvas
                            dimensions={dimensions}
                            error={mapQuery.isError ? mapQuery.error : null}
                            isLoading={mapQuery.isPending}
                            onRetry={() => void mapQuery.refetch()}
                            totalMemories={mapQuery.data?.totalMemories}
                        />
                    </div>
                </div>
            </div>

            <FloatingUnderstandingAssistant dimensions={dimensions} />
        </section>
    );
}
