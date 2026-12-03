import { createStore } from "../create-store";

export type UserRole = "user" | "admin";

export type UserRoleState = {
    roleInitialized: boolean;
    userRole: UserRole;
};

// 角色状态只保存在浏览器内存，不代表后端权限。
export const userRoleStore = createStore<UserRoleState>({
    roleInitialized: false,
    userRole: "user",
});

export function setUserRole(userRole: UserRole): void {
    userRoleStore.setState((state) => ({ ...state, roleInitialized: true, userRole }));
}

export function syncUserRole(userRole: UserRole): void {
    userRoleStore.setState((state) =>
        state.roleInitialized && state.userRole === userRole ? state : { ...state, roleInitialized: true, userRole },
    );
}
