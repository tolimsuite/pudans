"use client";

import Image from "next/image";

import { Button, Card, Tag } from "tdesign-react";

import type { AiToolBadge } from "../composables/_ai-tool-catalog";
import styles from "../styles/ai-tool-card.module.css";
import { AiToolBadge as AiToolBadgeTag } from "./ai-tool-badge";

type AiToolCardProps = {
    badge?: AiToolBadge;
    category: string;
    cover: string;
    description: string;
    onSelect: () => void;
    title: string;
};

export function AiToolCard({ badge, category, cover, description, onSelect, title }: AiToolCardProps) {
    return (
        <div className={styles.cardShell}>
            <Card
                bordered
                bodyClassName={styles.cardBody}
                className={styles.card}
                cover={
                    <div className={styles.cover}>
                        <Image
                            alt={`${title} 封面`}
                            className={styles.coverImage}
                            fill
                            sizes="(max-width: 479px) 100vw, (max-width: 767px) 50vw, (max-width: 1023px) 33vw, 20vw"
                            src={cover}
                            unoptimized
                        />
                        <span aria-hidden className={styles.coverScrim} />
                        {badge ? <AiToolBadgeTag badge={badge} className={styles.badge} /> : null}
                        <Tag className={styles.category} size="small" variant="light-outline">
                            {category}
                        </Tag>
                    </div>
                }
            >
                <div className={styles.body}>
                    <div className={styles.titleRow}>
                        <span className={styles.title} title={title}>
                            {title}
                        </span>
                        <span className={styles.action}>打开配置</span>
                    </div>
                    <span className={styles.description}>{description}</span>
                </div>
            </Card>
            <Button
                aria-label={`${title}：${description}，打开配置面板`}
                className={styles.overlay}
                onClick={onSelect}
                type="button"
                variant="text"
            />
        </div>
    );
}
