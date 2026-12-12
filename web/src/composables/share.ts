type ShareOutcome = "cancelled" | "copied" | "failed" | "local-only" | "shared";

export type ShareCompletion = "copied" | "shared";

export type ShareAudience = "member" | "restricted";

type ShareResult = {
    outcome: ShareOutcome;
    url: string;
};

type ShareLinkInput = {
    copy: (text: string) => Promise<boolean>;
    path: string;
    title: string;
};

type ShareTarget = {
    localOnly: boolean;
    url: string;
};

type GlobalInfoPayload = {
    externalUrl?: unknown;
};

const GLOBAL_INFO_PATH = "/actuator/globalinfo";
const LOOPBACK_HOSTS = new Set(["0.0.0.0", "127.0.0.1", "::", "::1", "localhost"]);

// 分享链接优先使用站点设置中的对外地址，未配置时回退当前页面。
export async function shareLink({ copy, path, title }: ShareLinkInput): Promise<ShareResult> {
    const target = await resolveShareTarget(path);

    if (target.localOnly) {
        return { outcome: "local-only", url: target.url };
    }
    if (await copy(target.url)) {
        return { outcome: "copied", url: target.url };
    }

    if (typeof navigator.share === "function") {
        try {
            await navigator.share({ title, url: target.url });
            return { outcome: "shared", url: target.url };
        } catch (error) {
            if (isShareCancelled(error)) {
                return { outcome: "cancelled", url: target.url };
            }
        }
    }

    return { outcome: "failed", url: target.url };
}

// 本机或内网地址分享后外部成员无法访问，应提示先配置站点地址。
export function localShareWarning(url: string): string {
    return `当前站点地址为 ${url}，仅本机可访问。请管理员在“系统设置 > 站点地址”配置对外域名后再分享。`;
}

// 公开作品需登录访问，私有内容仅本人或管理员可访问。
export function shareSuccessMessage(outcome: ShareCompletion, audience: ShareAudience): string {
    if (audience === "member") {
        return outcome === "shared" ? "分享成功。" : "分享链接已复制，需登录后访问。";
    }

    return outcome === "shared" ? "分享完成，仅本人或管理员登录后可访问。" : "链接已复制，仅本人或管理员登录后可访问。";
}

// 分享已成功但计数记录失败时给出统一提示。
export function shareCountWarning(outcome: ShareCompletion, error: string): string {
    return `${outcome === "shared" ? "分享成功" : "链接已复制"}，但分享次数记录失败：${error}`;
}

async function resolveShareTarget(path: string): Promise<ShareTarget> {
    const origin = await resolveSiteOrigin();
    const url = absoluteShareUrl(path, origin);

    return { localOnly: isLoopbackHostname(new URL(url).hostname), url };
}

// 统一解析站点对外地址，分享入口和私域分享复用同一口径。
export async function resolveSiteOrigin(): Promise<string> {
    return (await configuredSiteUrl()) ?? window.location.origin;
}

// 将接口返回的相对分享路径拼成可复制的绝对地址。
export function absoluteShareUrl(path: string, origin: string): string {
    const base = origin.endsWith("/") ? origin : `${origin}/`;

    return new URL(path.replace(/^\/+/, ""), base).toString();
}

async function configuredSiteUrl(): Promise<string | undefined> {
    try {
        const response = await fetch(GLOBAL_INFO_PATH, { cache: "no-store" });

        if (!response.ok) {
            return undefined;
        }

        const payload = (await response.json()) as GlobalInfoPayload;

        if (typeof payload.externalUrl !== "string") {
            return undefined;
        }

        const url = new URL(payload.externalUrl);

        if (url.protocol !== "http:" && url.protocol !== "https:") {
            return undefined;
        }

        url.search = "";
        url.hash = "";

        return url.toString().replace(/\/+$/, "");
    } catch {
        return undefined;
    }
}

// 判断主机名是否只在本机可访问。
export function isLoopbackHostname(hostname: string): boolean {
    const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();

    return LOOPBACK_HOSTS.has(host) || host.endsWith(".localhost");
}

function isShareCancelled(error: unknown): boolean {
    return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}
