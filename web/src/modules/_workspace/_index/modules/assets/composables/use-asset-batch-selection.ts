"use client";

import { useCallback, useState } from "react";

type SelectableAsset = { id: string };

export type AssetBatchSelection = {
    allCurrentSelected: boolean;
    removeIds: (ids: readonly string[]) => void;
    selectedIds: ReadonlySet<string>;
    selectionMode: boolean;
    toggle: (id: string) => void;
    toggleCurrent: () => void;
    toggleSelectionMode: () => void;
};

export function useAssetBatchSelection(items: readonly SelectableAsset[]): AssetBatchSelection {
    const [selectionMode, setSelectionMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
    const allCurrentSelected = items.length > 0 && items.every((item) => selectedIds.has(item.id));

    const toggleSelectionMode = useCallback(() => {
        setSelectionMode((current) => {
            if (current) {
                setSelectedIds(new Set());
            }

            return !current;
        });
    }, []);
    const toggle = useCallback((id: string) => {
        setSelectedIds((current) => {
            const next = new Set(current);

            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }

            return next;
        });
    }, []);
    const toggleCurrent = useCallback(() => {
        setSelectedIds((current) => {
            const next = new Set(current);
            const selectedAll = items.length > 0 && items.every((item) => current.has(item.id));

            for (const item of items) {
                if (selectedAll) {
                    next.delete(item.id);
                } else {
                    next.add(item.id);
                }
            }

            return next;
        });
    }, [items]);
    const removeIds = useCallback((ids: readonly string[]) => {
        setSelectedIds((current) => {
            const next = new Set(current);

            for (const id of ids) {
                next.delete(id);
            }

            return next;
        });
    }, []);
    return {
        allCurrentSelected,
        removeIds,
        selectedIds,
        selectionMode,
        toggle,
        toggleCurrent,
        toggleSelectionMode,
    };
}
