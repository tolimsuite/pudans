"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useCopyToClipboard(resetInterval = 2000) {
    const [copied, setCopied] = useState(false);
    const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
        };
    }, []);

    const copy = useCallback(
        async (text: string) => {
            const succeed = () => {
                setCopied(true);
                if (timeoutRef.current) {
                    clearTimeout(timeoutRef.current);
                }
                timeoutRef.current = setTimeout(() => setCopied(false), resetInterval);
                return true;
            };

            if (navigator.clipboard?.writeText) {
                try {
                    await navigator.clipboard.writeText(text);
                    return succeed();
                } catch {
                    // 嵌入浏览器可能拒绝异步剪贴板，继续走选区复制。
                }
            }
            if (copyBySelection(text)) {
                return succeed();
            }

            setCopied(false);
            return false;
        },
        [resetInterval],
    );

    return { copied, copy };
}

// 异步剪贴板不可用时用临时选区复制，兼容嵌入式浏览器。
function copyBySelection(text: string): boolean {
    try {
        const area = document.createElement("textarea");

        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const copied = document.execCommand("copy");

        area.remove();
        return copied;
    } catch {
        return false;
    }
}
