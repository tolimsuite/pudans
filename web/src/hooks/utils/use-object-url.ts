import { useEffect, useMemo } from "react";

export function createPreviewUrl(file: File): string {
    return URL.createObjectURL(file);
}

export function revokePreviewUrl(url: string): void {
    URL.revokeObjectURL(url);
}

export function useObjectUrl(file: File | null): string | undefined {
    const previewUrl = useMemo(() => (file ? createPreviewUrl(file) : undefined), [file]);

    useEffect(
        () => () => {
            if (previewUrl) {
                revokePreviewUrl(previewUrl);
            }
        },
        [previewUrl],
    );

    return previewUrl;
}
