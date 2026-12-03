import type { ComposerSettingsValue } from "@/modules/_workspace/_index/components/floating-chat-composer/composer-types";

import { createStore } from "../create-store";
import { useStore } from "../use-store";

export type CreationReference = {
    assetId: string;
    audioEnabled?: boolean;
    file: File;
    key: string;
    kind: "image" | "video";
    modelId?: string;
    name: string;
    prompt?: string;
    settings?: Partial<Pick<ComposerSettingsValue, "background" | "duration" | "ratio" | "resolution">>;
};

type CreationReferenceState = {
    reference: CreationReference | null;
};

const creationReferenceStore = createStore<CreationReferenceState>({
    reference: null,
});

export function useCreationReference(): CreationReference | null {
    return useStore(creationReferenceStore).reference;
}

export function setCreationReference(reference: CreationReference): void {
    creationReferenceStore.setState(() => ({ reference }));
}

export function clearCreationReference(key?: string): void {
    creationReferenceStore.setState((state) => {
        if (state.reference && (key === undefined || state.reference.key === key)) {
            return { reference: null };
        }

        return state;
    });
}
