export type ShareOutcome = "cancelled" | "copied" | "failed" | "shared";

type ShareLinkInput = {
    copy: (text: string) => Promise<boolean>;
    title: string;
    url: string;
};

// 先复制链接，复制失败时再调用系统分享面板。
export async function shareLink({ copy, title, url }: ShareLinkInput): Promise<ShareOutcome> {
    if (await copy(url)) {
        return "copied";
    }

    if (typeof navigator.share === "function") {
        try {
            await navigator.share({ title, url });
            return "shared";
        } catch (error) {
            if (isShareCancelled(error)) {
                return "cancelled";
            }
        }
    }

    return "failed";
}

function isShareCancelled(error: unknown): boolean {
    return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}
