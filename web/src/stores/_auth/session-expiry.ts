import { axiosInstance } from "@pudans-dev/api-client";
import { isAxiosError } from "axios";

import { authStore } from "./store";
import { userRoleStore } from "./user-role-store";

let installed = false;

let redirecting = false;

export function installSessionExpiryHandler(): void {
    if (installed || typeof window === "undefined") {
        return;
    }
    installed = true;
    axiosInstance.interceptors.response.use(
        (response) => response,
        (error: unknown) => {
            if (isAxiosError(error) && error.response?.status === 401 && isProtectedApiRequest(error.config?.url)) {
                expireSession();
            }
            return Promise.reject(error);
        },
    );
}

function isProtectedApiRequest(url: string | undefined): boolean {
    return Boolean(url?.startsWith("/apis/"));
}

function expireSession(): void {
    authStore.setState(() => ({ session: null, twoFactorUsername: null }));
    userRoleStore.setState(() => ({ roleInitialized: false, userRole: "user" }));
    if (redirecting || window.location.pathname === "/sign-in" || window.location.pathname.startsWith("/s/")) {
        return;
    }
    redirecting = true;
    const target = new URL("/sign-in", window.location.origin);
    const redirect = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (redirect && redirect !== "/") {
        target.searchParams.set("redirect", redirect);
    }
    window.location.replace(target.toString());
}
