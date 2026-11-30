import { type CSSProperties, Fragment, type ReactNode, useEffect, useRef, useState } from "react";

import Image from "next/image";

import {
    ChatBubbleIcon,
    CompassIcon,
    DataBaseIcon,
    FocusIcon,
    ImageIcon,
    LayersIcon,
    LockOnIcon,
    SearchErrorIcon,
    UsercaseIcon,
} from "tdesign-icons-react";
import { Button, Loading } from "tdesign-react";

import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";
import { formatCount, formatDateTime } from "@/modules/_workspace/_console/composables/_format";

import { type UnderstandingDimensionView, formatConfidence } from "../composables/_understanding";
import styles from "../styles/deep-understanding.module.css";

const RADAR_CENTER = 50;
const RADAR_RADIUS_X = 40;
const RADAR_RADIUS_Y = 38;
const RADAR_START_ANGLE = -90;
const RADAR_SPOKE_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;
const INFLOW_ORBS = [0, 1, 2] as const;
const DIMENSION_ICON_SIZE = 17;

const DIMENSION_ICONS: Record<string, ReactNode> = {
    conversation: <ChatBubbleIcon size={DIMENSION_ICON_SIZE} />,
    creation: <ImageIcon size={DIMENSION_ICON_SIZE} />,
    fact: <DataBaseIcon size={DIMENSION_ICON_SIZE} />,
    intent: <CompassIcon size={DIMENSION_ICON_SIZE} />,
    preference: <FocusIcon size={DIMENSION_ICON_SIZE} />,
    project: <LayersIcon size={DIMENSION_ICON_SIZE} />,
    subject: <UsercaseIcon size={DIMENSION_ICON_SIZE} />,
};

type CognitionCanvasProps = {
    dimensions: readonly UnderstandingDimensionView[];
    error: Error | null;
    isLoading: boolean;
    onRetry: () => void;
    totalMemories?: number;
};

type PositionedDimension = UnderstandingDimensionView & {
    icon: ReactNode;
    x: number;
    y: number;
};

type CanvasStatePanelProps = {
    action?: ReactNode;
    copy: string;
    icon: ReactNode;
    title: string;
    tone: "alert" | "status";
};

function CanvasStatePanel({ action, copy, icon, title, tone }: CanvasStatePanelProps) {
    return (
        <div className={styles.canvasState} role={tone}>
            <span aria-hidden className={styles.canvasStateIcon}>
                {icon}
            </span>
            <span className={styles.canvasStateCopy}>
                <strong>{title}</strong>
                <p>{copy}</p>
            </span>
            {action ? <span className={styles.canvasStateAction}>{action}</span> : null}
        </div>
    );
}

function dimensionTitle(dimension: UnderstandingDimensionView): string {
    return [
        `${dimension.label} · ${formatCount(dimension.memoryCount)} 条记忆`,
        dimension.description,
        dimension.lastUpdatedAt ? `最后更新 ${formatDateTime(dimension.lastUpdatedAt)}` : null,
        `平均置信度 ${formatConfidence(dimension.averageConfidence)}`,
        `无记忆时：${dimension.emptyState}`,
    ]
        .filter(Boolean)
        .join("\n");
}

export function CognitionCanvas({ dimensions, error, isLoading, onRetry, totalMemories }: CognitionCanvasProps) {
    const stageRef = useRef<HTMLDivElement>(null);
    const [stageSize, setStageSize] = useState({ height: 0, width: 0 });

    useEffect(() => {
        const stage = stageRef.current;

        if (!stage) {
            return;
        }

        const syncStageSize = () => setStageSize({ height: stage.clientHeight, width: stage.clientWidth });
        const observer = new ResizeObserver(syncStageSize);

        syncStageSize();
        observer.observe(stage);

        return () => observer.disconnect();
    }, []);

    const positionedDimensions: PositionedDimension[] = dimensions.map((dimension, index) => {
        const angle = RADAR_START_ANGLE + (index * 360) / dimensions.length;
        const radians = (angle * Math.PI) / 180;

        return {
            ...dimension,
            icon: DIMENSION_ICONS[dimension.dimension] ?? <LayersIcon size={DIMENSION_ICON_SIZE} />,
            x: RADAR_CENTER + RADAR_RADIUS_X * Math.cos(radians),
            y: RADAR_CENTER + RADAR_RADIUS_Y * Math.sin(radians),
        };
    });
    const derivedTotal = dimensions.reduce((sum, dimension) => sum + dimension.memoryCount, 0);
    const total = totalMemories ?? derivedTotal;
    const hasMapData = !isLoading && (!error || dimensions.length > 0);
    const scopeLabel = hasMapData
        ? `当前工作区 · ${formatCount(total)} 条个人记忆`
        : isLoading
          ? "当前工作区 · 正在统计个人记忆"
          : "当前工作区 · 个人记忆统计不可用";
    const mapError = error ? consoleErrorMessage(error, "认知地图读取失败，请稍后重试。") : null;
    const emptyCopy = "当前还没有启用的理解维度。请在 DANS 能力目录中配置理解维度后再查看。";

    return (
        <section aria-busy={isLoading} aria-labelledby="cognition-canvas-title" className={styles.canvas}>
            <header className={styles.canvasHeader}>
                <div className={styles.canvasTitle}>
                    <span aria-hidden className={styles.liveDot} />
                    <span id="cognition-canvas-title">认知空间</span>
                    <span className={styles.canvasCode}>MEMORY MAP</span>
                </div>
                <span className={styles.canvasScope} title="地图仅统计当前工作区的个人记忆，不包含公共记忆。">
                    <LockOnIcon size={13} />
                    {scopeLabel}
                </span>
            </header>

            {error && dimensions.length > 0 ? (
                <div className={styles.canvasNotice} role="alert">
                    <span className={styles.canvasNoticeText}>
                        {mapError ?? "认知地图刷新失败，请稍后重试。"}当前显示上次读取结果。
                    </span>
                    <Button onClick={onRetry} size="small" variant="outline">
                        重试
                    </Button>
                </div>
            ) : null}

            <div className={styles.stage} ref={stageRef}>
                <div aria-hidden className={styles.stageGrid} />
                <div aria-hidden className={styles.stageGlow} />
                <div className={styles.radarField}>
                    <div aria-hidden className={`${styles.orbitRing} ${styles.orbitOuter}`} />
                    <div aria-hidden className={`${styles.orbitRing} ${styles.orbitMiddle}`} />
                    <div aria-hidden className={`${styles.orbitRing} ${styles.orbitInner}`} />
                    <div aria-hidden className={styles.coreHalo} />
                </div>

                {positionedDimensions.length > 0 ? (
                    <>
                        <svg aria-hidden className={styles.edges} preserveAspectRatio="none" viewBox="0 0 100 100">
                            {RADAR_SPOKE_ANGLES.map((angle) => (
                                <line
                                    className={styles.spoke}
                                    key={angle}
                                    transform={`rotate(${angle} 50 50)`}
                                    x1="50"
                                    x2="50"
                                    y1="50"
                                    y2="4"
                                />
                            ))}
                            {positionedDimensions.map((dimension, index) => (
                                <line
                                    className={`${styles.edge} ${dimension.memoryCount > 0 ? "" : styles.edgeMuted}`}
                                    key={`${dimension.dimension}-${index}`}
                                    x1="50"
                                    x2={dimension.x}
                                    y1="50"
                                    y2={dimension.y}
                                />
                            ))}
                        </svg>

                        <div aria-hidden className={styles.edgeOrbs}>
                            {stageSize.width > 0
                                ? positionedDimensions
                                      .filter((dimension) => dimension.memoryCount > 0)
                                      .map((dimension, dimensionIndex) => {
                                          const startX = (dimension.x / 100) * stageSize.width;
                                          const startY = (dimension.y / 100) * stageSize.height;
                                          const deltaX = stageSize.width / 2 - startX;
                                          const deltaY = stageSize.height / 2 - startY;
                                          const orbStyle = (delay: number) =>
                                              ({
                                                  animationDelay: `${delay}s`,
                                                  left: `${startX}px`,
                                                  top: `${startY}px`,
                                                  "--orb-x": `${deltaX}px`,
                                                  "--orb-y": `${deltaY}px`,
                                              }) as CSSProperties;

                                          return (
                                              <Fragment key={`${dimension.dimension}-${dimensionIndex}`}>
                                                  {INFLOW_ORBS.map((orb) => (
                                                      <span
                                                          className={styles.edgeOrb}
                                                          key={orb}
                                                          style={orbStyle(orb * -0.92 + dimensionIndex * -0.18)}
                                                      />
                                                  ))}
                                                  <span
                                                      className={`${styles.edgeOrb} ${styles.edgeOrbReturn}`}
                                                      style={orbStyle(-1.45 + dimensionIndex * -0.22)}
                                                  />
                                              </Fragment>
                                          );
                                      })
                                : null}
                        </div>
                    </>
                ) : null}

                <div className={styles.core}>
                    <Image
                        alt=""
                        aria-hidden
                        className={styles.coreMark}
                        height={32}
                        priority
                        src="/brand/icon-small.svg"
                        unoptimized
                        width={32}
                    />
                    <strong>DANS</strong>
                    <span>认知核心</span>
                </div>

                {positionedDimensions.length > 0 ? (
                    <div aria-label="认知维度" className={styles.dimensionNodes} role="list">
                        {positionedDimensions.map((dimension, index) => {
                            const title = dimensionTitle(dimension);

                            return (
                                <div
                                    aria-label={title}
                                    className={`${styles.dimensionNode} ${
                                        dimension.memoryCount > 0 ? "" : styles.dimensionNodeEmpty
                                    }`}
                                    key={`${dimension.dimension}-${index}`}
                                    role="listitem"
                                    style={{ left: `${dimension.x}%`, top: `${dimension.y}%` }}
                                    title={title}
                                >
                                    <span aria-hidden className={styles.nodeIcon}>
                                        {dimension.icon}
                                    </span>
                                    <span className={styles.nodeLabel}>{dimension.label}</span>
                                    <span className={styles.nodeCount}>
                                        {dimension.memoryCount > 0
                                            ? `${formatCount(dimension.memoryCount)} 条`
                                            : "暂无"}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                ) : null}

                {isLoading ? (
                    <CanvasStatePanel
                        copy="正在读取当前工作区的个人记忆分布。"
                        icon={<Loading loading size="18px" />}
                        title="正在读取理解地图"
                        tone="status"
                    />
                ) : error && dimensions.length === 0 ? (
                    <CanvasStatePanel
                        action={
                            <Button onClick={onRetry} size="small" variant="outline">
                                重试
                            </Button>
                        }
                        copy={mapError ?? "认知地图读取失败，请稍后重试。"}
                        icon={<SearchErrorIcon size={20} />}
                        title="理解地图读取失败"
                        tone="alert"
                    />
                ) : dimensions.length === 0 ? (
                    <CanvasStatePanel
                        copy={emptyCopy}
                        icon={<LayersIcon size={20} />}
                        title="暂无理解维度"
                        tone="status"
                    />
                ) : null}
            </div>
        </section>
    );
}
