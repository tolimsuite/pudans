"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AddIcon, RefreshIcon, SearchIcon, SoundIcon } from "tdesign-icons-react";
import { Alert, Button, Card, Empty, Input, RadioGroup, Select, Skeleton } from "tdesign-react";

import { confirmGlobalDialog } from "@/components/ui";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { usePermission } from "@/hooks/utils/use-permission";

import { consoleErrorMessage } from "../../../composables/_errors";
import { useConsoleSession } from "../../../composables/_session";
import { DansPage } from "../components/page";
import {
    type VoiceProfile,
    archiveManagedVoice,
    archiveVoice,
    deleteManagedVoice,
    deleteVoice,
    disableVoice,
    listAllVoices,
    listMyVoices,
    listPublicVoices,
    previewVoice,
    publishVoice,
} from "../composables/_dans";
import { DANS_VOICE_ALL_KEY, DANS_VOICE_MINE_KEY, DANS_VOICE_PUBLIC_KEY } from "../composables/_query-keys";
import { VoiceCard } from "./components/voice-card";
import { VoiceDetail } from "./components/voice-detail";
import { VoiceDialog } from "./components/voice-dialog";
import { defaultVoicePreviewText, voiceLanguageLabel } from "./composables/_voice-language";
import {
    voiceInstruction,
    voiceMetaText,
    voiceOwnerLabel,
    voicePreviewUrl,
    voiceProviderLabel,
} from "./composables/_voice-meta";

const MANAGE_TABS = [
    { label: "全部音色", value: "all" },
    { label: "我的音色", value: "mine" },
    { label: "公开音色", value: "public" },
] as const;

const USER_TABS = [
    { label: "我的音色", value: "mine" },
    { label: "公开音色", value: "public" },
] as const;

type VoiceTab = (typeof MANAGE_TABS)[number]["value"];
type VoiceAction = "archive" | "delete" | "disable" | "publish";

const KIND_OPTIONS = [
    { label: "全部类型", value: "all" },
    { label: "系统音色", value: "SYSTEM" },
    { label: "克隆音色", value: "CLONED" },
    { label: "设计音色", value: "DESIGNED" },
];

const STATUS_OPTIONS = [
    { label: "全部状态", value: "all" },
    { label: "已启用", value: "ACTIVE" },
    { label: "待审核", value: "PENDING" },
    { label: "已拒绝", value: "REJECTED" },
    { label: "已停用", value: "DISABLED" },
    { label: "已归档", value: "ARCHIVED" },
];

// 音色库统一管理范围切换、筛选与试听状态，避免各视图重复维护。
export function VoiceLibraryView({ mode = "manage" }: { mode?: "manage" | "user" }) {
    const [tab, setTab] = useState<VoiceTab>(mode === "user" ? "mine" : "all");
    const [keyword, setKeyword] = useState("");
    const [kind, setKind] = useState("all");
    const [status, setStatus] = useState("all");
    const [detailId, setDetailId] = useState<string>();
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingVoice, setEditingVoice] = useState<VoiceProfile>();
    const [pendingVoiceId, setPendingVoiceId] = useState<string>();
    const [playingId, setPlayingId] = useState<string>();
    const [previewingId, setPreviewingId] = useState<string>();
    const audioRef = useRef<HTMLAudioElement>(null);
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const sessionQuery = useConsoleSession();
    const { allowed: canManage } = usePermission(
        { permissions: sessionQuery.data?.uiPermissions },
        "creation-content:manage-voices",
    );
    const username = sessionQuery.data?.username;
    const canCreate = mode === "user" || canManage;

    const allQuery = useQuery({
        enabled: mode === "manage",
        queryFn: () => listAllVoices(100),
        queryKey: DANS_VOICE_ALL_KEY,
    });
    const mineQuery = useQuery({
        enabled: mode === "user" || tab === "mine",
        queryFn: () => listMyVoices(100),
        queryKey: DANS_VOICE_MINE_KEY,
    });
    const publicQuery = useQuery({
        enabled: mode === "user" || tab === "public",
        queryFn: () => listPublicVoices(100),
        queryKey: DANS_VOICE_PUBLIC_KEY,
    });
    const activeQuery = tab === "mine" ? mineQuery : tab === "public" ? publicQuery : allQuery;
    const voices = useMemo(() => activeQuery.data?.items ?? [], [activeQuery.data?.items]);
    const allVoices = allQuery.data?.items ?? [];
    // 用户模式合并本人与公开音色，不触碰管理员全量接口。
    const userVoices = useMemo(() => {
        const seen = new Set<string>();

        return [...(mineQuery.data?.items ?? []), ...(publicQuery.data?.items ?? [])].filter((voice) => {
            if (seen.has(voice.id)) {
                return false;
            }
            seen.add(voice.id);

            return true;
        });
    }, [mineQuery.data?.items, publicQuery.data?.items]);
    const metricVoices = mode === "manage" ? allVoices : userVoices;
    const normalizedKeyword = keyword.trim().toLowerCase();
    const filteredVoices = useMemo(
        () =>
            voices.filter((voice) => {
                if (kind !== "all" && voice.kind !== kind) {
                    return false;
                }
                if (status !== "all" && voice.status !== status) {
                    return false;
                }
                if (!normalizedKeyword) {
                    return true;
                }

                return [
                    voice.name,
                    voice.ownerId,
                    voiceOwnerLabel(voice.ownerId),
                    voice.provider,
                    voiceProviderLabel(voice.provider),
                    voiceInstruction(voice),
                    voiceMetaText(voice, "language"),
                    voiceLanguageLabel(voiceMetaText(voice, "language")),
                ].some((value) => value?.toLowerCase().includes(normalizedKeyword));
            }),
        [kind, normalizedKeyword, status, voices],
    );
    const detailVoice =
        voices.find((voice) => voice.id === detailId) ??
        allVoices.find((voice) => voice.id === detailId) ??
        userVoices.find((voice) => voice.id === detailId);
    const hasFilters = Boolean(keyword) || kind !== "all" || status !== "all";
    const myVoices = mineQuery.data?.items ?? [];
    const publicVoices = publicQuery.data?.items ?? [];
    const myActiveCount = myVoices.filter((voice) => voice.status === "ACTIVE").length;
    const publicActiveCount = publicVoices.filter(
        (voice) => voice.status === "ACTIVE" && voice.visibility === "public",
    ).length;
    const activeCount = metricVoices.filter((voice) => voice.status === "ACTIVE").length;
    const publicCount = metricVoices.filter(
        (voice) => voice.status === "ACTIVE" && voice.visibility === "public",
    ).length;
    const systemCount = metricVoices.filter((voice) => voice.kind === "SYSTEM").length;
    const tabs = mode === "user" ? USER_TABS : MANAGE_TABS;
    // 管理端可操作全部音色，用户端只允许操作本人创建的音色。
    const canOperateVoice = (voice: VoiceProfile) =>
        mode === "user" ? Boolean(username && voice.ownerId === username) : canManage;
    const canDeleteVoice = (voice: VoiceProfile) =>
        canOperateVoice(voice) &&
        voice.kind !== "SYSTEM" &&
        (voice.status === "ARCHIVED" || voice.status === "DISABLED");
    // 刷新只重取当前范围，避免切换标签时重复请求无关列表。
    const refresh = () => void activeQuery.refetch();
    // 清除筛选但不切换标签，保留用户当前的数据范围。
    const resetFilters = () => {
        setKeyword("");
        setKind("all");
        setStatus("all");
    };
    // 管理动作影响三个范围，统一失效可避免标签之间显示旧状态。
    const invalidateVoices = () => queryClient.invalidateQueries({ queryKey: ["dans", "voices"] });
    // 停止后归零播放进度，确保下次试听从开头开始。
    const stopPreview = () => {
        const audio = audioRef.current;
        if (audio) {
            audio.pause();
            audio.currentTime = 0;
        }
        setPlayingId(undefined);
    };
    // 试听只播放后端下发的 TTS 地址，保持单实例并拒绝归档音色。
    const togglePreview = async (voice: VoiceProfile) => {
        const audio = audioRef.current;
        if (!audio) {
            prompt.warning({ content: "当前浏览器无法播放试听音频。" });
            return;
        }
        if (playingId === voice.id) {
            stopPreview();
            return;
        }
        if (previewingId === voice.id) {
            return;
        }
        audio.pause();
        audio.currentTime = 0;
        setPreviewingId(voice.id);
        try {
            const language = voiceMetaText(voice, "language");
            const text = voiceMetaText(voice, "sampleText") ?? defaultVoicePreviewText(language);
            const url = voicePreviewUrl(voice) ?? (await previewVoice(voice.id, { language, text }));
            audio.src = url;
            await audio.play();
            setPlayingId(voice.id);
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "试听音频加载失败。") });
            setPlayingId(undefined);
        } finally {
            setPreviewingId(undefined);
        }
    };
    // 操作成功后统一刷新查询，确保详情与列表状态同步。
    const runAction = async (voice: VoiceProfile, action: VoiceAction) => {
        setPendingVoiceId(voice.id);
        try {
            if (action === "publish") {
                await publishVoice(voice.id);
                prompt.success({ content: "音色已公开发布。" });
            } else if (action === "disable") {
                await disableVoice(voice.id);
                prompt.success({ content: "音色已停用。" });
            } else if (action === "delete") {
                if (mode === "user") {
                    await deleteVoice(voice.id);
                } else {
                    await deleteManagedVoice(voice.id);
                }
                prompt.success({ content: "音色已删除。" });
            } else {
                if (mode === "user") {
                    await archiveVoice(voice.id);
                } else {
                    await archiveManagedVoice(voice.id);
                }
                prompt.success({ content: "音色已归档。" });
            }
            await invalidateVoices();
        } catch (error) {
            prompt.error({ content: consoleErrorMessage(error, "音色操作失败。") });
        } finally {
            setPendingVoiceId(undefined);
        }
    };
    // 归档和停用影响后续使用，必须先让用户确认影响范围。
    const confirmAction = (voice: VoiceProfile, action: "archive" | "delete" | "disable") => {
        const content =
            action === "archive"
                ? `归档后音色将不可再用于语音生成，确定归档“${voice.name ?? voice.id}”吗？`
                : action === "disable"
                  ? `停用后音色将不可再被引用，确定停用“${voice.name ?? voice.id}”吗？`
                  : `删除后音色会同时从供应商移除且无法恢复，确定删除“${voice.name ?? voice.id}”吗？`;
        confirmGlobalDialog({
            content,
            danger: true,
            onConfirm: () => void runAction(voice, action),
            title: action === "archive" ? "归档音色" : action === "disable" ? "停用音色" : "删除音色",
        });
    };
    // 新建前清空编辑对象，避免表单沿用上一次编辑数据。
    const openCreate = () => {
        setEditingVoice(undefined);
        setDialogOpen(true);
    };
    // 编辑前关闭详情，避免两个弹窗叠加遮挡表单。
    const openEdit = (voice: VoiceProfile) => {
        setDetailId(undefined);
        setEditingVoice(voice);
        setDialogOpen(true);
    };
    // 关闭详情时同步停止试听，避免隐藏音频继续播放。
    const closeDetail = () => {
        if (detailVoice && playingId === detailVoice.id) {
            stopPreview();
        }
        setDetailId(undefined);
    };

    useEffect(
        () => () => {
            audioRef.current?.pause();
        },
        [],
    );

    return (
        <DansPage
            actions={
                <div className="flex flex-wrap items-center justify-end gap-2">
                    {canCreate ? (
                        <Button icon={<AddIcon />} onClick={openCreate} theme="primary">
                            新建音色
                        </Button>
                    ) : null}
                    <Button icon={<RefreshIcon />} loading={activeQuery.isFetching} onClick={refresh} variant="outline">
                        刷新
                    </Button>
                </div>
            }
            breadcrumbParents={mode === "user" ? ["创作"] : undefined}
            description={
                mode === "user"
                    ? "创建并管理自己的克隆音色与设计音色，浏览公开音色并试听。"
                    : "管理系统音色、克隆音色与设计音色，试听样本并控制公开范围、停用与归档状态。"
            }
            icon={<SoundIcon size={22} />}
            metrics={
                mode === "user"
                    ? [
                          { label: "我的音色", value: String(myVoices.length) },
                          { label: "我的已启用", value: String(myActiveCount) },
                          { label: "公开音色", value: String(publicActiveCount) },
                          { label: "可见音色", value: String(userVoices.length) },
                      ]
                    : [
                          { label: "音色总数", value: String(allVoices.length) },
                          { label: "已启用", value: String(activeCount) },
                          { label: "公开音色", value: String(publicCount) },
                          { label: "系统音色", value: String(systemCount) },
                      ]
            }
            section="创作"
            title="音色库"
        >
            <div className="flex min-w-0 flex-col gap-4">
                <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                    <RadioGroup
                        className="w-fit"
                        onChange={(value) => setTab(String(value) as VoiceTab)}
                        options={tabs.map((item) => ({ label: item.label, value: item.value }))}
                        theme="button"
                        value={tab}
                        variant="default-filled"
                    />
                    <span className="shrink-0 text-xs text-[var(--td-text-color-secondary)]">
                        {filteredVoices.length === voices.length
                            ? `共 ${voices.length} 个音色`
                            : `筛选出 ${filteredVoices.length} / ${voices.length} 个音色`}
                    </span>
                </div>

                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <div className="w-full min-w-0 sm:w-[300px]">
                        <Input
                            clearable
                            onChange={(value) => setKeyword(value)}
                            placeholder="搜索音色名称、风格或厂商"
                            prefixIcon={<SearchIcon />}
                            value={keyword}
                        />
                    </div>
                    <div className="w-full min-w-0 sm:w-[160px]">
                        <Select onChange={(value) => setKind(String(value))} options={KIND_OPTIONS} value={kind} />
                    </div>
                    <div className="w-full min-w-0 sm:w-[150px]">
                        <Select
                            onChange={(value) => setStatus(String(value))}
                            options={STATUS_OPTIONS}
                            value={status}
                        />
                    </div>
                    {hasFilters ? (
                        <Button onClick={resetFilters} size="small" variant="text">
                            清除筛选
                        </Button>
                    ) : null}
                </div>

                {activeQuery.error ? (
                    <Alert
                        message={consoleErrorMessage(activeQuery.error, "音色列表加载失败。")}
                        operation={
                            <Button onClick={refresh} size="small" variant="text">
                                重试
                            </Button>
                        }
                        theme="error"
                    />
                ) : activeQuery.isPending ? (
                    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                        {Array.from({ length: 6 }, (_, index) => (
                            <Card bordered className="min-w-0" key={index}>
                                <Skeleton animation="gradient" rowCol={[1, 2, 1, 2]} />
                            </Card>
                        ))}
                    </div>
                ) : voices.length === 0 ? (
                    <Card bordered={false}>
                        <Empty
                            action={
                                canCreate ? (
                                    <Button icon={<AddIcon />} onClick={openCreate} theme="primary">
                                        新建音色
                                    </Button>
                                ) : undefined
                            }
                            description={
                                tab === "mine"
                                    ? "当前账号还没有创建音色。"
                                    : tab === "public"
                                      ? "暂无公开音色。"
                                      : "暂无音色。"
                            }
                        />
                    </Card>
                ) : filteredVoices.length === 0 ? (
                    <Card bordered={false}>
                        <Empty
                            action={
                                <Button onClick={resetFilters} variant="outline">
                                    清除筛选
                                </Button>
                            }
                            description="没有匹配的音色。"
                        />
                    </Card>
                ) : (
                    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                        {filteredVoices.map((voice) => (
                            <VoiceCard
                                canArchive={canOperateVoice(voice) && voice.status !== "ARCHIVED"}
                                canDelete={canDeleteVoice(voice)}
                                canDisable={
                                    mode === "manage" &&
                                    canManage &&
                                    voice.status !== "DISABLED" &&
                                    voice.status !== "ARCHIVED"
                                }
                                canEdit={
                                    canOperateVoice(voice) && voice.status !== "DISABLED" && voice.status !== "ARCHIVED"
                                }
                                canPublish={
                                    mode === "manage" &&
                                    canManage &&
                                    voice.status === "ACTIVE" &&
                                    voice.visibility !== "public"
                                }
                                key={voice.id}
                                onArchive={
                                    canOperateVoice(voice) && voice.status !== "ARCHIVED"
                                        ? () => confirmAction(voice, "archive")
                                        : undefined
                                }
                                onDelete={canDeleteVoice(voice) ? () => confirmAction(voice, "delete") : undefined}
                                onDisable={
                                    mode === "manage" &&
                                    canManage &&
                                    voice.status !== "DISABLED" &&
                                    voice.status !== "ARCHIVED"
                                        ? () => confirmAction(voice, "disable")
                                        : undefined
                                }
                                onEdit={
                                    canOperateVoice(voice) && voice.status !== "DISABLED" && voice.status !== "ARCHIVED"
                                        ? () => openEdit(voice)
                                        : undefined
                                }
                                onOpen={() => setDetailId(voice.id)}
                                onPlay={() => void togglePreview(voice)}
                                onPublish={
                                    mode === "manage" &&
                                    canManage &&
                                    voice.status === "ACTIVE" &&
                                    voice.visibility !== "public"
                                        ? () => void runAction(voice, "publish")
                                        : undefined
                                }
                                playing={playingId === voice.id}
                                voice={voice}
                            />
                        ))}
                    </div>
                )}
            </div>

            <audio aria-hidden className="hidden" onEnded={() => setPlayingId(undefined)} ref={audioRef} />

            {detailVoice ? (
                <VoiceDetail
                    canArchive={canOperateVoice(detailVoice) && detailVoice.status !== "ARCHIVED"}
                    canDelete={canDeleteVoice(detailVoice)}
                    canEdit={
                        canOperateVoice(detailVoice) &&
                        detailVoice.status !== "DISABLED" &&
                        detailVoice.status !== "ARCHIVED"
                    }
                    onArchive={
                        canOperateVoice(detailVoice) && detailVoice.status !== "ARCHIVED"
                            ? () => confirmAction(detailVoice, "archive")
                            : undefined
                    }
                    onDelete={canDeleteVoice(detailVoice) ? () => confirmAction(detailVoice, "delete") : undefined}
                    onClose={closeDetail}
                    onDisable={mode === "manage" && canManage ? () => confirmAction(detailVoice, "disable") : undefined}
                    onEdit={() => openEdit(detailVoice)}
                    onPlay={() => void togglePreview(detailVoice)}
                    onPublish={
                        mode === "manage" && canManage ? () => void runAction(detailVoice, "publish") : undefined
                    }
                    pending={pendingVoiceId === detailVoice.id}
                    playing={playingId === detailVoice.id}
                    voice={detailVoice}
                />
            ) : null}

            {dialogOpen ? (
                <VoiceDialog
                    mode={mode}
                    onClose={() => setDialogOpen(false)}
                    onSaved={() => void invalidateVoices()}
                    voice={editingVoice}
                />
            ) : null}
        </DansPage>
    );
}
