import { Tag } from "tdesign-react";

import type { AiToolBadge as AiToolBadgeData, AiToolBadgeTone } from "../composables/_ai-tool-catalog";

const BADGE_THEME: Record<AiToolBadgeTone, "danger" | "default" | "primary" | "success"> = {
    beta: "default",
    cyan: "primary",
    hot: "danger",
    new: "success",
};

type AiToolBadgeProps = {
    badge: AiToolBadgeData;
    className?: string;
};

export function AiToolBadge({ badge, className }: AiToolBadgeProps) {
    return (
        <Tag className={className} size="small" theme={BADGE_THEME[badge.tone]} variant="dark">
            {badge.label}
        </Tag>
    );
}
