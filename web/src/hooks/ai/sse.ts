export type SseEvent = {
    event: string;
    data: string;
    id?: string;
};

export function parseSseBlock(block: string): SseEvent | null {
    let event = "message";
    let id: string | undefined;
    const dataLines: string[] = [];

    for (const line of block.split(/\r?\n/)) {
        if (!line || line.startsWith(":")) {
            continue;
        }

        const separator = line.indexOf(":");
        const field = separator === -1 ? line : line.slice(0, separator);
        const value = separator === -1 ? "" : line.slice(separator + 1).replace(/^ /, "");

        if (field === "event") {
            event = value;
        } else if (field === "data") {
            dataLines.push(value);
        } else if (field === "id") {
            id = value;
        }
    }

    if (dataLines.length === 0) {
        return null;
    }

    return { event, data: dataLines.join("\n"), id };
}
