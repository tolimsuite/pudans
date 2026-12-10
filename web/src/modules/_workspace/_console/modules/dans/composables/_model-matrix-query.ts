import { useCallback, useMemo } from "react";

import { useQuery } from "@tanstack/react-query";

import {
    listAiChannelModels,
    listAiDefaultModels,
    listAiModels,
    listAiProviderModels,
    listWorkspaceAiChannels,
} from "./_dans";
import { buildModelMatrixRows, modelMatrixMetrics } from "./_model-matrix";
import { useOfficialModels } from "./_official-models";
import {
    AI_CHANNELS_KEY,
    AI_CHANNEL_MODELS_KEY,
    AI_DEFAULT_MODELS_KEY,
    AI_MODELS_KEY,
    AI_PROVIDER_MODELS_KEY,
} from "./_query-keys";

export function useModelMatrix() {
    const modelsQuery = useQuery({ queryFn: listAiModels, queryKey: AI_MODELS_KEY });
    const routesQuery = useQuery({ queryFn: listAiChannelModels, queryKey: AI_CHANNEL_MODELS_KEY });
    const defaultsQuery = useQuery({ queryFn: listAiDefaultModels, queryKey: AI_DEFAULT_MODELS_KEY });
    const catalogQuery = useQuery({ queryFn: listAiProviderModels, queryKey: AI_PROVIDER_MODELS_KEY });
    const channelsQuery = useQuery({ queryFn: listWorkspaceAiChannels, queryKey: AI_CHANNELS_KEY });
    const official = useOfficialModels();
    const { refetch: refetchModels } = modelsQuery;
    const { refetch: refetchRoutes } = routesQuery;
    const { refetch: refetchDefaults } = defaultsQuery;
    const { refetch: refetchCatalog } = catalogQuery;
    const { refetch: refetchChannels } = channelsQuery;
    const { refetch: refetchOfficial } = official;
    const models = useMemo(() => modelsQuery.data ?? [], [modelsQuery.data]);
    const routes = useMemo(() => routesQuery.data ?? [], [routesQuery.data]);
    const defaults = useMemo(() => defaultsQuery.data ?? [], [defaultsQuery.data]);
    const catalogModels = useMemo(() => catalogQuery.data ?? [], [catalogQuery.data]);
    const channels = useMemo(() => channelsQuery.data ?? [], [channelsQuery.data]);
    const builtRows = useMemo(
        () =>
            buildModelMatrixRows({
                catalogModels,
                channels,
                isOfficial: official.isOfficial,
                models,
                routes,
            }),
        [catalogModels, channels, models, official.isOfficial, routes],
    );
    const rows = useMemo(
        () =>
            builtRows.filter(
                (row) =>
                    row.enabled &&
                    row.availableRouteCount > 0 &&
                    row.adaptationStatus !== "RETIRED" &&
                    row.adaptationStatus !== "PLACEHOLDER",
            ),
        [builtRows],
    );
    const plazaRows = useMemo(() => rows.filter((row) => row.enabled), [rows]);
    const visibleModelIds = useMemo(
        () => new Set(rows.flatMap((row) => (row.persistedModel ? [row.persistedModel.id] : []))),
        [rows],
    );
    const visibleModels = useMemo(
        () => models.filter((model) => visibleModelIds.has(model.id)),
        [models, visibleModelIds],
    );
    const activeChannelIds = useMemo(
        () => new Set(channels.filter((channel) => channel.status === "active").map((channel) => channel.id)),
        [channels],
    );
    const availableRoutes = useMemo(
        () =>
            routes.filter(
                (route) =>
                    route.enabled &&
                    route.channelId &&
                    route.modelId &&
                    activeChannelIds.has(route.channelId) &&
                    visibleModelIds.has(route.modelId),
            ),
        [activeChannelIds, routes, visibleModelIds],
    );
    const metrics = useMemo(() => modelMatrixMetrics(rows, defaults), [defaults, rows]);
    const plazaMetrics = useMemo(() => modelMatrixMetrics(plazaRows, defaults), [defaults, plazaRows]);
    const error =
        modelsQuery.error ??
        routesQuery.error ??
        defaultsQuery.error ??
        catalogQuery.error ??
        channelsQuery.error ??
        official.error;
    const loading =
        modelsQuery.isPending ||
        routesQuery.isPending ||
        defaultsQuery.isPending ||
        catalogQuery.isPending ||
        channelsQuery.isPending ||
        official.loading;
    const refreshing =
        modelsQuery.isFetching ||
        routesQuery.isFetching ||
        defaultsQuery.isFetching ||
        catalogQuery.isFetching ||
        channelsQuery.isFetching ||
        official.refreshing;
    const refresh = useCallback(async () => {
        await Promise.all([
            refetchModels(),
            refetchRoutes(),
            refetchDefaults(),
            refetchCatalog(),
            refetchChannels(),
            refetchOfficial(),
        ]);
    }, [refetchCatalog, refetchChannels, refetchDefaults, refetchModels, refetchOfficial, refetchRoutes]);

    return {
        catalogModels,
        channels,
        defaults,
        error,
        loading,
        metrics,
        models: visibleModels,
        plazaMetrics,
        plazaRows,
        refresh,
        refreshing,
        rows,
        routes: availableRoutes,
    };
}
