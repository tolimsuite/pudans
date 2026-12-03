"use client";

import { useCallback, useRef, useState } from "react";

import { type SseEvent, parseSseBlock } from "@/hooks/ai/sse";
import { useStreamReader } from "@/hooks/ai/use-stream-reader";

export type { SseEvent } from "@/hooks/ai/sse";

export type SseOptions = {
    onEvent?: (event: SseEvent) => void;
};

export function useSse({ onEvent }: SseOptions = {}) {
    const bufferRef = useRef("");
    const [lastEvent, setLastEvent] = useState<SseEvent | null>(null);

    const emitEvent = useCallback(
        (event: SseEvent) => {
            setLastEvent(event);
            onEvent?.(event);
        },
        [onEvent],
    );

    const flush = useCallback(() => {
        const remaining = bufferRef.current;
        bufferRef.current = "";
        if (!remaining.trim()) {
            return;
        }

        const event = parseSseBlock(remaining);
        if (event) {
            emitEvent(event);
        }
    }, [emitEvent]);

    const {
        text,
        loading,
        error,
        read: readStream,
        abort,
    } = useStreamReader({
        onChunk: (chunk) => {
            bufferRef.current += chunk;
            const blocks = bufferRef.current.split(/\r?\n\r?\n/);
            bufferRef.current = blocks.pop() ?? "";

            for (const block of blocks) {
                const event = parseSseBlock(block);
                if (event) {
                    emitEvent(event);
                }
            }
        },
        onDone: flush,
    });

    const read = useCallback(
        async (input: RequestInfo | URL, init?: RequestInit) => {
            bufferRef.current = "";
            setLastEvent(null);
            return readStream(input, init);
        },
        [readStream],
    );

    const reset = useCallback(() => {
        bufferRef.current = "";
        setLastEvent(null);
    }, []);

    return { text, loading, error, lastEvent, read, abort, reset };
}
