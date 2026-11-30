"use client";

import { useStore } from "../use-store";
import { type UserRoleState, userRoleStore } from "./user-role-store";

export function useUserRole(): UserRoleState {
    return useStore(userRoleStore);
}
