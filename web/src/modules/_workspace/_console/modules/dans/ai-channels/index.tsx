"use client";

import { useCallback, useMemo, useState } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudIcon } from "tdesign-icons-react";
import { Alert, Button, Loading } from "tdesign-react";

import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";

import { DansPage } from "../components/page";
import { invalidateAiRuntimeCaches } from "../composables/_ai-cache";
import {
    type AiChannel,
    type AiChannelModel,
    type AiChannelTestResult,
    type AiModel,
    type AiProviderDescriptor,
    type AiProviderModelDescriptor,
    createAiChannel,
    createAiModel,
    deleteAiChannel,
    deleteAiChannelModel,
    importAiChannelModels,
    listAiChannelModels,
    listAiModels,
    listAiProviderModels,
    listAiProviders,
    listWorkspaceAiChannels,
    testAiChannel,
    updateAiChannel,
    updateAiChannelModel,
    updateAiModel,
} from "../composables/_dans";
import { catalogModelCreateInput } from "../composables/_model-matrix";
import {
    AI_CHANNELS_KEY,
    AI_CHANNEL_MODELS_KEY,
    AI_MODELS_KEY,
    AI_PROVIDERS_KEY,
    AI_PROVIDER_MODELS_KEY,
} from "../composables/_query-keys";
import { AddProviderDialog } from "./components/add-provider-dialog";
import {
    type ChannelModelDeleteResult,
    type ChannelModelDeleteTarget,
    type ChannelModelToggleResult,
    type ChannelModelToggleTarget,
    ChannelModels,
} from "./components/channel-models";
import { CustomModelDialog } from "./components/custom-model-dialog";
import { ProviderDetail, type ProviderDraft } from "./components/provider-detail";
import { ProviderOverview } from "./components/provider-overview";
import { type ProviderEntry, ProviderSidebar } from "./components/provider-sidebar";

function configText(config: Record<string, unknown> | undefined, key: string): string | undefined {
    const value = config?.[key];
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function normalized(value?: string): string {
    return value?.trim().toLowerCase() ?? "";
}

function configuredProviderDescriptors(
    channels: AiChannel[],
    providers: AiProviderDescriptor[],
): AiProviderDescriptor[] {
    const builtIn = new Set(providers.map((provider) => provider.provider.toLowerCase()));
    const seen = new Set<string>();
    const descriptors: AiProviderDescriptor[] = [];

    for (const channel of channels) {
        const provider = channel.provider?.trim();
        if (!provider || builtIn.has(provider.toLowerCase()) || seen.has(provider.toLowerCase())) {
            continue;
        }
        seen.add(provider.toLowerCase());
        const displayName = configText(channel.config, "displayName") ?? provider;
        descriptors.push({
            catalogProviders: [provider],
            defaultBaseUrl: channel.baseUrl,
            defaultProtocol: channel.protocol ?? "chat-completions",
            description: configText(channel.config, "description"),
            displayName,
            logoUrl: configText(channel.config, "logoUrl"),
            protocols: channel.protocol ? [channel.protocol] : undefined,
            provider,
            requiresBaseUrl: true,
        });
    }

    return descriptors.sort((left, right) => left.displayName.localeCompare(right.displayName, "zh-CN"));
}

export function AiChannelsView() {
    const prompt = useMessagePrompt();
    const queryClient = useQueryClient();
    const [selectedProvider, setSelectedProvider] = useState<string>();
    const [providerSearch, setProviderSearch] = useState("");
    const [addOpen, setAddOpen] = useState(false);
    const [modelDialog, setModelDialog] = useState<{
        catalog?: AiProviderModelDescriptor;
        model?: AiModel;
        route?: AiChannelModel;
    }>();
    const [fetchingModels, setFetchingModels] = useState(false);
    const providersQuery = useQuery({
        queryFn: listAiProviders,
        queryKey: AI_PROVIDERS_KEY,
    });
    const channelsQuery = useQuery({
        queryFn: listWorkspaceAiChannels,
        queryKey: AI_CHANNELS_KEY,
    });
    const modelsQuery = useQuery({
        queryFn: listAiModels,
        queryKey: AI_MODELS_KEY,
    });
    const routesQuery = useQuery({
        queryFn: listAiChannelModels,
        queryKey: AI_CHANNEL_MODELS_KEY,
    });
    const catalogQuery = useQuery({
        queryFn: listAiProviderModels,
        queryKey: AI_PROVIDER_MODELS_KEY,
    });
    const { refetch: refetchProviders } = providersQuery;
    const { refetch: refetchChannels } = channelsQuery;
    const { refetch: refetchModels } = modelsQuery;
    const { refetch: refetchRoutes } = routesQuery;
    const { refetch: refetchCatalog } = catalogQuery;
    const providers = useMemo(() => providersQuery.data ?? [], [providersQuery.data]);
    const channels = useMemo(() => channelsQuery.data ?? [], [channelsQuery.data]);
    const models = useMemo(() => modelsQuery.data ?? [], [modelsQuery.data]);
    const routes = useMemo(() => routesQuery.data ?? [], [routesQuery.data]);
    const catalogModels = useMemo(() => catalogQuery.data ?? [], [catalogQuery.data]);
    const allProviders = useMemo(
        () => [...providers, ...configuredProviderDescriptors(channels, providers)],
        [channels, providers],
    );
    const entries = useMemo<ProviderEntry[]>(
        () =>
            allProviders.map((descriptor) => ({
                channel: channels.find((channel) => channel.provider === descriptor.provider),
                descriptor,
            })),
        [allProviders, channels],
    );

    const selectedEntry = selectedProvider
        ? entries.find((entry) => entry.descriptor.provider === selectedProvider)
        : undefined;
    const resolvedProvider = selectedEntry?.descriptor.provider;
    const selectedChannel = selectedEntry?.channel;
    const selectedProviderBuiltIn = selectedEntry
        ? providers.some((provider) => normalized(provider.provider) === normalized(selectedEntry.descriptor.provider))
        : false;
    const selectedProviderCatalog = useMemo(
        () => catalogModels.filter((model) => normalized(model.provider) === normalized(resolvedProvider)),
        [catalogModels, resolvedProvider],
    );
    const selectedRoutes = useMemo(
        () => routes.filter((route) => route.channelId === selectedChannel?.id),
        [routes, selectedChannel?.id],
    );
    const connectivityOptions = useMemo(() => {
        const names = new Map(models.map((model) => [model.id, model.displayName ?? model.logicalName]));
        const options = new Map<string, string>();
        for (const route of selectedRoutes) {
            const upstream = route.upstreamModelKey?.trim();
            if (upstream) {
                const label = route.modelId ? names.get(route.modelId) : undefined;
                options.set(upstream, label ?? upstream);
            }
        }
        return Array.from(options, ([value, label]) => ({ label, value }));
    }, [models, selectedRoutes]);
    const routeCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const route of routes) {
            if (!route.channelId) {
                continue;
            }
            counts.set(route.channelId, (counts.get(route.channelId) ?? 0) + 1);
        }

        return counts;
    }, [routes]);
    const firstError =
        providersQuery.error ?? channelsQuery.error ?? modelsQuery.error ?? routesQuery.error ?? catalogQuery.error;
    const refreshing =
        providersQuery.isFetching ||
        channelsQuery.isFetching ||
        modelsQuery.isFetching ||
        routesQuery.isFetching ||
        catalogQuery.isFetching;

    const refreshAll = useCallback(async () => {
        await Promise.all([refetchProviders(), refetchChannels(), refetchModels(), refetchRoutes(), refetchCatalog()]);
    }, [refetchCatalog, refetchChannels, refetchModels, refetchProviders, refetchRoutes]);

    const persistChannel = useCallback(
        async (draft: ProviderDraft): Promise<AiChannel> => {
            if (!selectedEntry) {
                throw new Error("请选择服务商。");
            }
            const base = {
                baseUrl: draft.baseUrl,
                protocol: selectedEntry.descriptor.defaultProtocol,
                provider: selectedEntry.descriptor.provider,
                status: draft.enabled ? "active" : "disabled",
            };
            const cachedChannels = queryClient.getQueryData<AiChannel[]>(AI_CHANNELS_KEY) ?? [];
            const currentChannel =
                cachedChannels.find((channel) => channel.id === selectedChannel?.id) ??
                cachedChannels.find(
                    (channel) => normalized(channel.provider) === normalized(selectedEntry.descriptor.provider),
                ) ??
                selectedChannel;
            const saved = currentChannel
                ? await updateAiChannel(currentChannel.id, {
                      ...base,
                      credentials: draft.apiKey ? { apiKey: draft.apiKey } : undefined,
                  })
                : await createAiChannel({
                      ...base,
                      credentials: draft.apiKey ? { apiKey: draft.apiKey } : undefined,
                  });
            queryClient.setQueryData<AiChannel[]>(AI_CHANNELS_KEY, (current = []) => {
                const existing = current.findIndex((channel) => channel.id === saved.id);
                if (existing < 0) {
                    return [...current, saved];
                }
                return current.map((channel) => (channel.id === saved.id ? saved : channel));
            });
            await queryClient.invalidateQueries({ queryKey: AI_CHANNELS_KEY });
            await invalidateAiRuntimeCaches(queryClient);
            return saved;
        },
        [queryClient, selectedChannel, selectedEntry],
    );

    const test = useCallback(
        async (channel: AiChannel, model?: string): Promise<AiChannelTestResult> => {
            const result = await testAiChannel(channel.id, model);
            await queryClient.invalidateQueries({ queryKey: AI_CHANNELS_KEY });
            return result;
        },
        [queryClient],
    );

    const fetchModels = useCallback(async () => {
        if (!selectedChannel) {
            throw new Error("请先保存渠道配置。");
        }
        setFetchingModels(true);
        try {
            const result = await importAiChannelModels(selectedChannel.id);
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: AI_MODELS_KEY }),
                queryClient.invalidateQueries({ queryKey: AI_CHANNEL_MODELS_KEY }),
                invalidateAiRuntimeCaches(queryClient),
            ]);
            prompt.success({
                content: `模型列表已同步：发现 ${result.discovered} 个，新增 ${result.created} 个，更新 ${result.updated} 个。`,
            });
        } finally {
            setFetchingModels(false);
        }
    }, [prompt, queryClient, selectedChannel]);

    const setModelsEnabled = useCallback(
        async (targets: ChannelModelToggleTarget[], enabled: boolean): Promise<ChannelModelToggleResult> => {
            const results = await Promise.allSettled(
                targets.map(async (target) => {
                    if (target.route) {
                        return {
                            kind: "route" as const,
                            route: await updateAiChannelModel(target.route.id, { enabled }),
                        };
                    }
                    if (!target.catalog) {
                        throw new Error("模型缺少渠道路由或官方目录信息。");
                    }
                    if (target.model) {
                        return {
                            kind: "model" as const,
                            model: await updateAiModel(target.model.id, {
                                status: enabled ? "active" : "disabled",
                            }),
                        };
                    }
                    return {
                        kind: "model" as const,
                        model: await createAiModel(
                            catalogModelCreateInput(target.catalog, enabled ? "active" : "disabled"),
                        ),
                    };
                }),
            );
            const savedRoutes = results.flatMap((result) =>
                result.status === "fulfilled" && result.value.kind === "route" ? [result.value.route] : [],
            );
            const savedModels = results.flatMap((result) =>
                result.status === "fulfilled" && result.value.kind === "model" ? [result.value.model] : [],
            );
            const routeById = new Map(savedRoutes.map((route) => [route.id, route]));
            const modelById = new Map(savedModels.map((model) => [model.id, model]));

            if (routeById.size > 0) {
                queryClient.setQueryData<AiChannelModel[]>(AI_CHANNEL_MODELS_KEY, (current) =>
                    current?.map((route) => routeById.get(route.id) ?? route),
                );
            }
            if (modelById.size > 0) {
                queryClient.setQueryData<AiModel[]>(AI_MODELS_KEY, (current) => {
                    if (!current) {
                        return current;
                    }
                    const updated = current.map((model) => modelById.get(model.id) ?? model);
                    const created = savedModels.filter((model) => !updated.some((item) => item.id === model.id));

                    return [...updated, ...created];
                });
            }
            await Promise.allSettled([
                ...(routeById.size > 0 ? [queryClient.invalidateQueries({ queryKey: AI_CHANNEL_MODELS_KEY })] : []),
                ...(modelById.size > 0 ? [queryClient.invalidateQueries({ queryKey: AI_MODELS_KEY })] : []),
                invalidateAiRuntimeCaches(queryClient),
            ]);
            const failures: ChannelModelToggleResult["failures"] = [];
            let changed = 0;

            results.forEach((result, index) => {
                if (result.status === "rejected") {
                    const target = targets[index];
                    failures.push({
                        id: target?.id ?? "",
                        message: consoleErrorMessage(result.reason, "模型状态更新失败。"),
                        name: target?.displayName ?? "未知模型",
                    });
                    return;
                }

                changed += 1;
            });

            return { changed, failures };
        },
        [queryClient],
    );

    const deleteModelRoutes = useCallback(
        async (targets: ChannelModelDeleteTarget[]): Promise<ChannelModelDeleteResult> => {
            const results = await Promise.allSettled(
                targets.map(async (target) => {
                    await deleteAiChannelModel(target.route.id);
                    return target.route.id;
                }),
            );
            const deletedIds: string[] = [];
            const failures: ChannelModelDeleteResult["failures"] = [];

            results.forEach((result, index) => {
                const target = targets[index];
                if (result.status === "fulfilled") {
                    deletedIds.push(result.value);
                    return;
                }
                failures.push({
                    id: target?.id ?? "",
                    message: consoleErrorMessage(result.reason, "模型路由移除失败。"),
                    name: target?.displayName ?? "未知模型",
                });
            });

            if (deletedIds.length > 0) {
                const deleted = new Set(deletedIds);
                queryClient.setQueryData<AiChannelModel[]>(AI_CHANNEL_MODELS_KEY, (current) => {
                    if (!current) {
                        return current;
                    }

                    return current.filter((route) => !deleted.has(route.id));
                });
                await Promise.all([
                    queryClient.invalidateQueries({ queryKey: AI_CHANNEL_MODELS_KEY }),
                    invalidateAiRuntimeCaches(queryClient),
                ]);
            }

            return { deletedIds, failures };
        },
        [queryClient],
    );

    const deleteProviderEntry = useCallback(
        async (entry: ProviderEntry): Promise<void> => {
            const channel = entry.channel;
            if (!channel) {
                throw new Error("当前服务商尚未配置，没有可删除的渠道。");
            }

            const entryRoutes = routes.filter((route) => route.channelId === channel.id);
            if (entryRoutes.length > 0) {
                const targetRoutes = entryRoutes.map((route) => {
                    const model = models.find((candidate) => candidate.id === route.modelId);

                    return {
                        displayName:
                            model?.displayName?.trim() || model?.logicalName || route.upstreamModelKey || route.id,
                        id: route.id,
                        route,
                    };
                });
                const result = await deleteModelRoutes(targetRoutes);
                if (result.failures.length > 0) {
                    const firstFailure = result.failures[0];
                    throw new Error(
                        `已移除 ${result.deletedIds.length} 条路由，仍有 ${result.failures.length} 条移除失败：${
                            firstFailure?.name ?? "未知模型"
                        } ${firstFailure?.message ?? ""}`,
                    );
                }
            }

            try {
                await deleteAiChannel(channel.id);
            } catch (error) {
                await Promise.all([
                    queryClient.invalidateQueries({ queryKey: AI_CHANNELS_KEY }),
                    queryClient.invalidateQueries({ queryKey: AI_CHANNEL_MODELS_KEY }),
                    invalidateAiRuntimeCaches(queryClient),
                ]);
                throw new Error(
                    `模型路由已移除，但服务商配置删除失败：${consoleErrorMessage(error, "服务端拒绝删除。")}`,
                    {
                        cause: error,
                    },
                );
            }

            queryClient.setQueryData<AiChannel[]>(AI_CHANNELS_KEY, (current) => {
                if (!current) {
                    return current;
                }

                return current.filter((candidate) => candidate.id !== channel.id);
            });
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: AI_CHANNELS_KEY }),
                queryClient.invalidateQueries({ queryKey: AI_CHANNEL_MODELS_KEY }),
                invalidateAiRuntimeCaches(queryClient),
            ]);
            setSelectedProvider(undefined);
            const builtIn = providers.some(
                (provider) => normalized(provider.provider) === normalized(entry.descriptor.provider),
            );
            prompt.success({
                content: builtIn ? "服务商配置已删除；内置服务商目录仍会保留。" : "服务商配置已删除。",
            });
        },
        [deleteModelRoutes, models, prompt, providers, queryClient, routes],
    );

    const deleteProvider = useCallback(async (): Promise<void> => {
        if (!selectedEntry) {
            throw new Error("请选择服务商。");
        }

        await deleteProviderEntry(selectedEntry);
    }, [deleteProviderEntry, selectedEntry]);

    const showAllProviders = useCallback(() => setSelectedProvider(undefined), []);

    const toggleProvider = useCallback(
        async (entry: ProviderEntry, enabled: boolean) => {
            if (!entry.channel) {
                setSelectedProvider(entry.descriptor.provider);
                return;
            }
            const saved = await updateAiChannel(entry.channel.id, { status: enabled ? "active" : "disabled" });
            queryClient.setQueryData<AiChannel[]>(AI_CHANNELS_KEY, (current = []) =>
                current.map((channel) => (channel.id === saved.id ? saved : channel)),
            );
            await queryClient.invalidateQueries({ queryKey: AI_CHANNELS_KEY });
            await invalidateAiRuntimeCaches(queryClient);
        },
        [queryClient],
    );

    return (
        <DansPage icon={<CloudIcon size={22} />} section="AI" showOverview={false} title="AI 服务商">
            {firstError ? (
                <Alert
                    message={consoleErrorMessage(firstError)}
                    operation={
                        <Button onClick={() => void refreshAll()} size="small" variant="text">
                            重试
                        </Button>
                    }
                    theme="error"
                />
            ) : null}

            <div className="grid min-h-[640px] overflow-hidden rounded-xl border border-[var(--td-border-level-1-color)] bg-[var(--td-bg-color-container)] lg:grid-cols-[280px_minmax(0,1fr)]">
                <ProviderSidebar
                    entries={entries}
                    loading={providersQuery.isPending || channelsQuery.isPending}
                    onAdd={() => setAddOpen(true)}
                    onRefresh={refreshAll}
                    onSearchChange={setProviderSearch}
                    onSelect={setSelectedProvider}
                    onShowAll={showAllProviders}
                    refreshing={refreshing}
                    search={providerSearch}
                    selectedProvider={resolvedProvider}
                />

                <main className="min-w-0">
                    {providersQuery.isPending ? (
                        <div className="grid min-h-96 place-items-center">
                            <Loading />
                        </div>
                    ) : selectedEntry ? (
                        <>
                            <ProviderDetail
                                builtIn={selectedProviderBuiltIn}
                                channel={selectedChannel}
                                descriptor={selectedEntry.descriptor}
                                key={`${selectedEntry.descriptor.provider}:${selectedChannel?.id ?? "new"}`}
                                modelOptions={connectivityOptions}
                                onDelete={deleteProvider}
                                onPersist={persistChannel}
                                onTest={test}
                                routeCount={selectedRoutes.length}
                            />
                            <ChannelModels
                                catalogModels={selectedProviderCatalog}
                                channel={selectedChannel}
                                descriptor={selectedEntry.descriptor}
                                error={catalogQuery.error ?? routesQuery.error ?? modelsQuery.error}
                                fetching={fetchingModels}
                                loading={routesQuery.isPending || modelsQuery.isPending || catalogQuery.isPending}
                                models={models}
                                onAddCustom={() => setModelDialog({})}
                                onConfigure={(payload) => setModelDialog(payload)}
                                onDeleteRoutes={deleteModelRoutes}
                                onFetch={fetchModels}
                                onRefresh={refreshAll}
                                onSetEnabled={setModelsEnabled}
                                routes={selectedRoutes}
                            />
                        </>
                    ) : (
                        <ProviderOverview
                            entries={entries}
                            onDelete={deleteProviderEntry}
                            onSelect={setSelectedProvider}
                            onToggle={toggleProvider}
                            routeCounts={routeCounts}
                            search={providerSearch}
                        />
                    )}
                </main>
            </div>

            {addOpen ? (
                <AddProviderDialog
                    existingProviderIds={entries.map((entry) => entry.descriptor.provider)}
                    onClose={() => setAddOpen(false)}
                    onCreated={(created) => {
                        queryClient.setQueryData<AiChannel[]>(AI_CHANNELS_KEY, (current = []) => [
                            ...current.filter((channel) => channel.id !== created.id),
                            created,
                        ]);
                        setSelectedProvider(created.provider ?? created.id);
                        void refreshAll();
                    }}
                />
            ) : null}

            {modelDialog && selectedChannel && selectedEntry ? (
                <CustomModelDialog
                    catalog={modelDialog.catalog}
                    channelId={selectedChannel.id}
                    key={modelDialog.route?.id ?? modelDialog.model?.id ?? modelDialog.catalog?.modelId ?? "new"}
                    model={modelDialog.model}
                    onClose={() => setModelDialog(undefined)}
                    onSaved={() => {
                        void queryClient.invalidateQueries({ queryKey: AI_MODELS_KEY });
                        void queryClient.invalidateQueries({ queryKey: AI_CHANNEL_MODELS_KEY });
                        void invalidateAiRuntimeCaches(queryClient);
                    }}
                    provider={selectedEntry.descriptor}
                    route={modelDialog.route}
                />
            ) : null}
        </DansPage>
    );
}
