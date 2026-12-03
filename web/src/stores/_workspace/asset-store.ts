import { createStore } from "../create-store";
import { useStore } from "../use-store";

export const ASSET_KIND_ALL = "all";

export type AssetSyncState = {
    kindFilter: string;
    lastAssetId: string | null;
    lastSyncedAt: string | null;
};

const assetStore = createStore<AssetSyncState>({
    kindFilter: ASSET_KIND_ALL,
    lastAssetId: null,
    lastSyncedAt: null,
});

export function useAssetStore(): AssetSyncState {
    return useStore(assetStore);
}

export function setAssetKindFilter(kindFilter: string): void {
    assetStore.setState((state) => (state.kindFilter === kindFilter ? state : { ...state, kindFilter }));
}

// 成功任务写入资产后记录真实资产标识，供后台同标签页即时定位。
export function markAssetSynced(assetId?: string): void {
    if (!assetId) {
        return;
    }

    assetStore.setState((state) => ({
        ...state,
        lastAssetId: assetId,
        lastSyncedAt: new Date().toISOString(),
    }));
}
