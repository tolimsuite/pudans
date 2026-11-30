"use client";

import { useEffect } from "react";

import { isDemoMode } from "@/demo/_demo-mode";
import { useConsoleSession } from "@/modules/_workspace/_console/composables/_session";
import { initializeUserRole, useUserRole } from "@/stores/_auth";

export function useEffectiveUserRole() {
    const sessionQuery = useConsoleSession();
    const { roleInitialized, userRole } = useUserRole();
    const session = sessionQuery.data;

    useEffect(() => {
        if (!session || isDemoMode()) {
            return;
        }

        const consoleAllowed =
            session.consoleAccessDisallowed === false || session.uiPermissions?.includes("*") === true;

        initializeUserRole(consoleAllowed ? "admin" : "user");
    }, [session]);

    return {
        ready: roleInitialized || isDemoMode() || sessionQuery.isError,
        session,
        userRole,
    };
}
