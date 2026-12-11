"use client";

import { useCallback } from "react";

import { localShareWarning, shareLink } from "@/composables/share";
import { useCopyToClipboard } from "@/hooks/ui/use-copy-to-clipboard";
import { useMessagePrompt } from "@/hooks/ui/use-message-prompt";
import { consoleErrorMessage } from "@/modules/_workspace/_console/composables/_errors";

import { shareConversationSession } from "./_conversation";

export function useConversationShare() {
    const { copy } = useCopyToClipboard();
    const prompt = useMessagePrompt();

    return useCallback(
        async (sessionId: string, title: string): Promise<boolean> => {
            try {
                const path = await shareConversationSession(sessionId);
                const { outcome, url } = await shareLink({ copy, path, title });

                if (outcome === "cancelled") {
                    return false;
                }
                if (outcome === "local-only") {
                    prompt.warning(localShareWarning(url));
                    return false;
                }
                if (outcome === "failed") {
                    prompt.warning({ content: "分享链接已生成，但复制失败，请手动复制后发送。" });
                    return false;
                }

                prompt.success({
                    content: outcome === "shared" ? "分享成功。" : "分享链接已复制，可发送给有权限的成员。",
                });
                return true;
            } catch (error) {
                prompt.error({ content: consoleErrorMessage(error, "分享链接生成失败，请稍后重试。") });
                return false;
            }
        },
        [copy, prompt],
    );
}
