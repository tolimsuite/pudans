export type ServerSentEventMessage = {
    data: string;
    event?: string;
    id?: string;
};

export async function readServerSentEvents(
    response: Response,
    onEvent: (message: ServerSentEventMessage) => void | Promise<void>,
): Promise<void> {
    if (!response.body) {
        throw new Error("浏览器不支持读取事件流。");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
        while (true) {
            const { done, value } = await reader.read();

            if (done) {
                break;
            }

            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split(/\r?\n\r?\n/);
            buffer = frames.pop() ?? "";

            for (const frame of frames) {
                if (!(await dispatchFrame(frame, onEvent))) {
                    return;
                }
            }
        }

        buffer += decoder.decode();
        if (buffer.trim()) {
            await dispatchFrame(buffer, onEvent);
        }
    } finally {
        reader.releaseLock();
    }
}

export async function serverSentEventErrorDetail(response: Response): Promise<string> {
    const body = await response.text().catch(() => "");

    if (!body.trim()) {
        return "";
    }

    try {
        const parsed = JSON.parse(body) as { detail?: unknown; message?: unknown };
        const detail = typeof parsed.detail === "string" ? parsed.detail.trim() : "";
        const message = typeof parsed.message === "string" ? parsed.message.trim() : "";

        return detail || message;
    } catch {
        return body.trim();
    }
}

export function serverSentEventHeaders(lastEventId?: string): HeadersInit {
    const headers: Record<string, string> = {
        Accept: "text/event-stream",
        "Cache-Control": "no-cache",
        "X-Requested-With": "XMLHttpRequest",
    };

    if (typeof window !== "undefined") {
        const workspace = window.location.pathname.match(/^\/workspace\/([^/?#]+)/)?.[1];

        if (workspace) {
            headers["X-Pudans-Workspace"] = decodeURIComponent(workspace);
        }
    }
    if (lastEventId) {
        headers["Last-Event-ID"] = lastEventId;
    }

    return headers;
}

async function dispatchFrame(
    frame: string,
    onEvent: (message: ServerSentEventMessage) => void | Promise<void>,
): Promise<boolean> {
    let eventName = "";
    let eventId = "";
    const dataLines: string[] = [];

    for (const line of frame.split(/\r?\n/)) {
        if (!line || line.startsWith(":")) {
            continue;
        }
        if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
            continue;
        }
        if (line.startsWith("id:")) {
            eventId = line.slice(3).trim();
            continue;
        }
        if (line.startsWith("data:")) {
            dataLines.push(line.slice(5).trimStart());
        }
    }

    if (dataLines.length === 0) {
        return true;
    }

    const data = dataLines.join("\n");

    if (data.trim() === "[DONE]") {
        return false;
    }

    await onEvent({
        data,
        event: eventName || undefined,
        id: eventId || undefined,
    });
    return true;
}
