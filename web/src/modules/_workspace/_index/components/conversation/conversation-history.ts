import { differenceInCalendarDays } from "date-fns";

import type { ConversationSession } from "../../composables/_conversation";

type ConversationSessionGroupKey =
    "pinned" | "today" | "yesterday" | "recent3Days" | "recent7Days" | "recent30Days" | "recent60Days" | "older";

export type ConversationSessionGroup = {
    key: ConversationSessionGroupKey;
    label: string;
    sessions: ConversationSession[];
};

type ConversationSessionTimeGroupKey = Exclude<ConversationSessionGroupKey, "pinned">;

const CONVERSATION_SESSION_GROUP_ORDER: readonly ConversationSessionGroupKey[] = [
    "pinned",
    "today",
    "yesterday",
    "recent3Days",
    "recent7Days",
    "recent30Days",
    "recent60Days",
    "older",
];

const CONVERSATION_SESSION_GROUP_LABELS: Record<ConversationSessionGroupKey, string> = {
    pinned: "置顶",
    today: "今天",
    yesterday: "昨天",
    recent3Days: "三天内",
    recent7Days: "7 天内",
    recent30Days: "30 天内",
    recent60Days: "60 天内",
    older: "更早",
};

function timestampValue(value?: string | null): number {
    if (!value) {
        return 0;
    }

    const timestamp = Date.parse(value);

    return Number.isNaN(timestamp) ? 0 : timestamp;
}

function latestTimestamp(...values: Array<string | null | undefined>): number {
    for (const value of values) {
        const timestamp = timestampValue(value);

        if (timestamp > 0) {
            return timestamp;
        }
    }

    return 0;
}

function conversationSessionActivityTimestamp(session: ConversationSession): number {
    return latestTimestamp(session.lastMessageAt, session.updatedAt, session.createdAt);
}

export function sortConversationSessions(sessions: readonly ConversationSession[]): ConversationSession[] {
    return [...sessions].sort((left, right) => {
        const leftPinned = Boolean(left.pinnedAt);
        const rightPinned = Boolean(right.pinnedAt);

        if (leftPinned !== rightPinned) {
            return leftPinned ? -1 : 1;
        }

        const activityDifference =
            conversationSessionActivityTimestamp(right) - conversationSessionActivityTimestamp(left);

        return activityDifference !== 0 ? activityDifference : left.id.localeCompare(right.id);
    });
}

export function groupConversationSessions(
    sessions: readonly ConversationSession[],
    now = new Date(),
): ConversationSessionGroup[] {
    const groups = new Map<ConversationSessionGroupKey, ConversationSession[]>();

    for (const session of sortConversationSessions(sessions)) {
        const key = session.pinnedAt ? "pinned" : conversationSessionTimeGroup(session, now);
        const group = groups.get(key);

        if (group) {
            group.push(session);
        } else {
            groups.set(key, [session]);
        }
    }

    return CONVERSATION_SESSION_GROUP_ORDER.flatMap((key) => {
        const groupSessions = groups.get(key);

        return groupSessions?.length
            ? [{ key, label: CONVERSATION_SESSION_GROUP_LABELS[key], sessions: groupSessions }]
            : [];
    });
}

export function touchConversationSession(
    session: ConversationSession,
    timestamp = new Date().toISOString(),
): ConversationSession {
    return {
        ...session,
        lastMessageAt: timestamp,
        updatedAt: timestamp,
    };
}

export function upsertConversationSession(
    sessions: readonly ConversationSession[] | undefined,
    session: ConversationSession,
): ConversationSession[] {
    const currentSessions = sessions ?? [];
    const existing = currentSessions.some((current) => current.id === session.id);
    const next = existing
        ? currentSessions.map((current) => (current.id === session.id ? { ...current, ...session } : current))
        : [...currentSessions, session];

    return sortConversationSessions(next);
}

function conversationSessionTimeGroup(session: ConversationSession, now: Date): ConversationSessionTimeGroupKey {
    const timestamp = conversationSessionActivityTimestamp(session);

    if (timestamp === 0) {
        return "older";
    }

    const activityDate = new Date(timestamp);

    if (Number.isNaN(activityDate.getTime())) {
        return "older";
    }

    const dayDifference = differenceInCalendarDays(now, activityDate);

    if (dayDifference <= 0) {
        return "today";
    }
    if (dayDifference === 1) {
        return "yesterday";
    }
    if (dayDifference <= 3) {
        return "recent3Days";
    }
    if (dayDifference <= 7) {
        return "recent7Days";
    }
    if (dayDifference <= 30) {
        return "recent30Days";
    }
    if (dayDifference <= 60) {
        return "recent60Days";
    }

    return "older";
}
