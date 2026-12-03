"use client";

import { useEffect } from "react";

import { useConsoleSession } from "@/modules/_workspace/_console/composables/_session";
import { syncUserRole, useUserRole } from "@/stores/_auth";

export function useEffectiveUserRole() {
    const sessionQuery = useConsoleSession();
    const { roleInitialized, userRole } = useUserRole();
    const session = sessionQuery.data;

    useEffect(() => {
        if (!sessionQuery.isSuccess && !sessionQuery.isError) {
            return;
        }

        syncUserRole(session?.authenticated === true && session.role === "admin" ? "admin" : "user");
    }, [session, sessionQuery.isError, sessionQuery.isSuccess]);

    return {
        ready: roleInitialized && (sessionQuery.isSuccess || sessionQuery.isError),
        session,
        userRole,
    };
}
