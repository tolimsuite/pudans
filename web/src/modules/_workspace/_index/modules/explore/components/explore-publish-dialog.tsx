"use client";

import { useMemo, useState } from "react";

import Image from "next/image";

import { Button, Checkbox } from "tdesign-react";

import { GlobalDialog } from "@/components/ui/global-dialog";

import { type ExploreItem, exploreItemCoverUrl, exploreItemTitle, exploreKindLabel } from "../composables/_explore";
import styles from "../styles/explore-view.module.css";
import { ExploreKindIcon } from "./explore-kind-icon";

type ExplorePublishDialogProps = {
    items: readonly ExploreItem[];
    onClose: () => void;
    onConfirm: (item: ExploreItem) => void;
    open: boolean;
};

export function ExplorePublishDialog({ items, onClose, onConfirm, open }: ExplorePublishDialogProps) {
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const selectedItem = useMemo(() => items.find((item) => item.assetId === selectedId) ?? null, [items, selectedId]);

    const closeDialog = () => {
        setSelectedId(null);
        onClose();
    };
    const confirmSelection = () => {
        if (selectedItem) {
            setSelectedId(null);
            onConfirm(selectedItem);
        }
    };

    return (
        <GlobalDialog
            footer={
                <div className={styles.publishDialogFooter}>
                    <Button onClick={closeDialog} size="large" variant="outline">
                        取消
                    </Button>
                    <Button disabled={!selectedItem} onClick={confirmSelection} size="large" theme="primary">
                        确认发布
                    </Button>
                </div>
            }
            onClose={closeDialog}
            open={open}
            title="发布作品至探索"
            width="min(680px, calc(100vw - 32px))"
        >
            <div className={styles.publishDialogBody}>
                <p className={styles.publishDialogCopy}>选择一件作品，发布后全站用户都能在探索页看到它。</p>
                {items.length > 0 ? (
                    <div aria-label="我的作品" className={styles.publishList} role="group">
                        {items.map((item) => {
                            const checked = item.assetId === selectedId;
                            const title = exploreItemTitle(item);
                            const coverUrl = exploreItemCoverUrl(item);
                            const modelLabel = item.model?.trim();

                            return (
                                <div
                                    className={`${styles.publishOption} ${checked ? styles.publishOptionSelected : ""}`}
                                    key={item.assetId}
                                >
                                    <Checkbox
                                        checked={checked}
                                        onChange={(nextChecked) => setSelectedId(nextChecked ? item.assetId : null)}
                                        value={item.assetId}
                                    >
                                        <span className={styles.publishOptionContent}>
                                            <span className={styles.publishThumb}>
                                                {coverUrl ? (
                                                    <Image
                                                        alt=""
                                                        aria-hidden
                                                        className={styles.publishThumbImage}
                                                        fill
                                                        sizes="72px"
                                                        src={coverUrl}
                                                        unoptimized
                                                    />
                                                ) : (
                                                    <span aria-hidden className={styles.publishThumbFallback}>
                                                        <ExploreKindIcon kind={item.kind} size={20} />
                                                    </span>
                                                )}
                                            </span>
                                            <span className={styles.publishCopy}>
                                                <span className={styles.publishTitle}>{title}</span>
                                                <span className={styles.publishMeta}>
                                                    {exploreKindLabel(item.kind)}
                                                    {modelLabel ? ` · ${modelLabel}` : ""}
                                                </span>
                                            </span>
                                        </span>
                                    </Checkbox>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className={styles.publishEmpty}>还没有可发布的作品，先去创作一件吧。</div>
                )}
            </div>
        </GlobalDialog>
    );
}
