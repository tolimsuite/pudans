"use client";

import { useCallback, useSyncExternalStore } from "react";

const SESSION_TOGGLE_EVENT = "session-toggle-change";

const ON_VALUE = "on";

const OFF_VALUE = "off";

const volatileValues = new Map<string, boolean>();

function readToggle(key: string, fallback: boolean) {
    try {
        const value = window.sessionStorage.getItem(key);
        if (value === ON_VALUE) {
            return true;
        }
        if (value === OFF_VALUE) {
            return false;
        }
    } catch {
        // 存储不可用时回退到内存状态，保持开关可用。
    }

    return volatileValues.get(key) ?? fallback;
}

function persistToggle(key: string, enabled: boolean) {
    volatileValues.set(key, enabled);
    try {
        window.sessionStorage.setItem(key, enabled ? ON_VALUE : OFF_VALUE);
    } catch {
        // 存储不可用时只更新内存状态。
    }

    window.dispatchEvent(new CustomEvent<string>(SESSION_TOGGLE_EVENT, { detail: key }));
}

function subscribe(key: string, onChange: () => void) {
    const handleChange = (event: Event) => {
        if (event instanceof CustomEvent && event.detail === key) {
            onChange();
        }
    };

    window.addEventListener(SESSION_TOGGLE_EVENT, handleChange);

    return () => window.removeEventListener(SESSION_TOGGLE_EVENT, handleChange);
}

export function useSessionToggle(key: string, initialValue = false) {
    const subscribeToKey = useCallback((onChange: () => void) => subscribe(key, onChange), [key]);
    const getSnapshot = useCallback(() => readToggle(key, initialValue), [key, initialValue]);
    const getServerSnapshot = useCallback(() => initialValue, [initialValue]);
    const enabled = useSyncExternalStore(subscribeToKey, getSnapshot, getServerSnapshot);
    const setEnabled = useCallback(
        (nextValue: boolean | ((previousValue: boolean) => boolean)) => {
            const current = readToggle(key, initialValue);
            const resolvedValue = typeof nextValue === "function" ? nextValue(current) : nextValue;

            persistToggle(key, resolvedValue);
        },
        [key, initialValue],
    );

    return [enabled, setEnabled] as const;
}
