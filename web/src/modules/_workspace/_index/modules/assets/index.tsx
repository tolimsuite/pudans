"use client";

import { type ReactNode, useState } from "react";

import { ChatBubbleIcon, FolderIcon, ImageIcon, LightbulbIcon, UsercaseIcon, VideoIcon } from "tdesign-icons-react";
import { Tabs } from "tdesign-react";

import { AssetLibrary } from "./components/asset-library";
import { ChatLibrary } from "./components/chat-library";
import { MediaLibrary } from "./components/media-library";
import { MemoryLibrary } from "./components/memory-library";
import { SubjectLibrary } from "./components/subject-library";
import styles from "./styles/assets-view.module.css";

const LIBRARY_TABS = [
    { label: "图片", value: "images" },
    { label: "视频", value: "videos" },
    { label: "聊天", value: "chats" },
    { label: "资产", value: "assets" },
    { label: "记忆", value: "memories" },
    { label: "主体", value: "subjects" },
] as const;

type LibraryTab = (typeof LIBRARY_TABS)[number]["value"];

const TAB_ICONS = {
    images: <ImageIcon size={16} />,
    videos: <VideoIcon size={16} />,
    chats: <ChatBubbleIcon size={16} />,
    assets: <FolderIcon size={16} />,
    memories: <LightbulbIcon size={16} />,
    subjects: <UsercaseIcon size={16} />,
} as const;

const TAB_DESCRIPTIONS: Record<LibraryTab, string> = {
    images: "查看当前工作区的图片资产，支持搜索、打开原文件或回到生成记录。",
    videos: "查看当前工作区的视频资产，支持播放、搜索或回到生成记录。",
    chats: "查看最近的 DANS 与创作会话，继续之前的对话。",
    assets: "管理音频、文档与其他文件，可通过原文件链接访问。",
    memories: "查看 DANS 在当前工作区保存的记忆与置信度信息。",
    subjects: "查看当前工作区中的角色、商品、场景与风格主体。",
};

function isLibraryTab(value: string): value is LibraryTab {
    return value in TAB_DESCRIPTIONS;
}

export function AssetsView() {
    const [activeTab, setActiveTab] = useState<LibraryTab>("images");
    const libraryViews = {
        images: <MediaLibrary key="images" kind="image" />,
        videos: <MediaLibrary key="videos" kind="video" />,
        chats: <ChatLibrary key="chats" />,
        assets: <AssetLibrary key="assets" />,
        memories: <MemoryLibrary key="memories" />,
        subjects: <SubjectLibrary key="subjects" />,
    } satisfies Record<LibraryTab, ReactNode>;

    return (
        <section aria-labelledby="assets-page-title" className={styles.page}>
            <div className={styles.scroller}>
                <div className={styles.content}>
                    <header className={styles.header}>
                        <div className={styles.headingGroup}>
                            <span className={styles.eyebrow}>创作资源</span>
                            <div className={styles.titleRow}>
                                <h1 className={styles.title} id="assets-page-title">
                                    资产和主体
                                </h1>
                                <span className={styles.hubTag}>资源中枢</span>
                            </div>
                            <p className={styles.description}>{TAB_DESCRIPTIONS[activeTab]}</p>
                        </div>
                        <div className={styles.archivePolicy}>
                            <span className={styles.archiveDot} />
                            <span>展示当前身份与工作区的数据</span>
                        </div>
                    </header>

                    <div className={styles.tabBar}>
                        <Tabs
                            list={LIBRARY_TABS.map((tab) => ({
                                label: (
                                    <span className={styles.tabLabel}>
                                        {TAB_ICONS[tab.value]}
                                        {tab.label}
                                    </span>
                                ),
                                value: tab.value,
                            }))}
                            onChange={(value) => {
                                const tab = String(value);

                                if (isLibraryTab(tab)) {
                                    setActiveTab(tab);
                                }
                            }}
                            value={activeTab}
                        />
                    </div>

                    {libraryViews[activeTab]}
                </div>
            </div>
        </section>
    );
}
