"use client";

import { FolderOpen } from "lucide-react";
import { CloseIcon } from "tdesign-icons-react";

import styles from "../../styles/ai-chat-composer.module.css";
import { ChatInputFeatureIcon } from "./chat-input-feature-icon";
import type { AiChatComposerCapsule } from "./chat-input-types";

type ChatInputSelectionChipsProps = {
    onRemove: (id: string) => void;
    onRemoveProject?: () => void;
    project?: { id: string; name: string } | null;
    selections: AiChatComposerCapsule[];
};

function selectionAccessibleLabels(selections: AiChatComposerCapsule[]): string[] {
    const totals = new Map<AiChatComposerCapsule["kind"], number>();
    const seen = new Map<AiChatComposerCapsule["kind"], number>();

    for (const selection of selections) {
        totals.set(selection.kind, (totals.get(selection.kind) ?? 0) + 1);
    }

    return selections.map((selection) => {
        const index = (seen.get(selection.kind) ?? 0) + 1;
        seen.set(selection.kind, index);

        return (totals.get(selection.kind) ?? 0) > 1 ? `${selection.label} ${index}` : selection.label;
    });
}

export function ChatInputSelectionChips({
    onRemove,
    onRemoveProject,
    project,
    selections,
}: ChatInputSelectionChipsProps) {
    const accessibleLabels = selectionAccessibleLabels(selections);

    return (
        <>
            {project ? (
                <button
                    aria-label={`取消项目${project.name}`}
                    className={styles.selectionChip}
                    onClick={onRemoveProject}
                    title={`点击取消项目${project.name}`}
                    type="button"
                >
                    <FolderOpen className={styles.selectionChipIcon} size={15} strokeWidth={1.9} />
                    <span>{project.name}</span>
                    <span aria-hidden className={styles.selectionChipClose}>
                        <CloseIcon size={12} />
                    </span>
                </button>
            ) : null}
            {selections.map((selection, index) => {
                const accessibleLabel = accessibleLabels[index] ?? selection.label;

                return (
                    <button
                        aria-label={`移除${accessibleLabel}`}
                        className={styles.selectionChip}
                        data-kind={selection.kind}
                        key={selection.id}
                        onClick={() => onRemove(selection.id)}
                        title={`点击移除${accessibleLabel}`}
                        type="button"
                    >
                        <ChatInputFeatureIcon
                            className={styles.selectionChipIcon}
                            kind={selection.kind}
                            size={15}
                            strokeWidth={1.9}
                        />
                        <span>{selection.label}</span>
                        <span aria-hidden className={styles.selectionChipClose}>
                            <CloseIcon size={12} />
                        </span>
                    </button>
                );
            })}
        </>
    );
}
