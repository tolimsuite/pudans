import type { ComposerTemplatePreset } from "@/modules/_workspace/_index/components/floating-chat-composer/composer-types";

import { createStore } from "../create-store";
import { useStore } from "../use-store";

type RemixPresetState = {
    preset: ComposerTemplatePreset | null;
};

const remixPresetStore = createStore<RemixPresetState>({
    preset: null,
});

export function useRemixPreset(): ComposerTemplatePreset | null {
    return useStore(remixPresetStore).preset;
}

export function setRemixPreset(preset: ComposerTemplatePreset): void {
    remixPresetStore.setState(() => ({ preset }));
}

export function clearRemixPreset(key?: string): void {
    remixPresetStore.setState((state) => {
        if (state.preset && (key === undefined || state.preset.key === key)) {
            return { preset: null };
        }

        return state;
    });
}
