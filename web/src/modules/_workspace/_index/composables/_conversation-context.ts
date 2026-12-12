"use client";

import { useEffect } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
    type ConversationContextView,
    conversationContextQueryKey,
    getConversationContext,
    subscribeAgentRunEvents,
} from "./_conversation";

const CONTEXT_STALE_TIME = 15_000;
const CONTEXT_FALLBACK_INTERVAL = 30_000;
const TERMINAL_EVENT_TYPES = new Set(["run.completed", "run.failed", "run.cancelled"]);

export function useConversationContext(sessionId: string | null, running: boolean) {
    const queryClient = useQueryClient();
    const query = useQuery<ConversationContextView>({
        enabled: Boolean(sessionId),
        queryFn: () => getConversationContext(sessionId ?? ""),
        queryKey: conversationContextQueryKey(sessionId ?? "none"),
        refetchInterval: running ? CONTEXT_FALLBACK_INTERVAL : false,
        refetchOnWindowFocus: false,
        staleTime: CONTEXT_STALE_TIME,
    });
    const runId = query.data?.lastRunId ?? undefined;

    useEffect(() => {
        if (!running || !sessionId || !runId) {
            return;
        }

        let stopped = false;
        let lastEventId: string | undefined;
        let attempt = 0;
        let retryTimer: number | undefined;
        const controller = new AbortController();
        const connect = async () => {
            try {
                await subscribeAgentRunEvents(runId, {
                    lastEventId,
                    onEvent: async (event) => {
                        if (event.type && TERMINAL_EVENT_TYPES.has(event.type)) {
                            stopped = true;
                            controller.abort();
                            await queryClient.invalidateQueries({
                                queryKey: conversationContextQueryKey(sessionId),
                            });
                        }
                    },
                    onEventId: (eventId) => {
                        lastEventId = eventId;
                    },
                    signal: controller.signal,
                });
            } catch {
                if (stopped || controller.signal.aborted) {
                    return;
                }
            }

            if (stopped || controller.signal.aborted) {
                return;
            }
            attempt = Math.min(attempt + 1, 6);
            retryTimer = window.setTimeout(connect, Math.min(30_000, 1_000 * 2 ** attempt));
        };

        void connect();

        return () => {
            stopped = true;
            controller.abort();
            if (retryTimer) {
                window.clearTimeout(retryTimer);
            }
        };
    }, [queryClient, runId, running, sessionId]);

    return query;
}
