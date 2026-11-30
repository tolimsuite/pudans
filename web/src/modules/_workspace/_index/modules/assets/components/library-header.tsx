import type { ReactNode } from "react";

import { LIBRARY_TONE_CLASS, type LibraryTone } from "../composables/_library-tone";
import styles from "../styles/assets-view.module.css";

type LibraryHeaderProps = {
    actions?: ReactNode;
    description: string;
    icon: ReactNode;
    id: string;
    meta?: ReactNode;
    title: string;
    tone: LibraryTone;
};

export function LibraryHeader({ actions, description, icon, id, meta, title, tone }: LibraryHeaderProps) {
    return (
        <div className={styles.libraryHeading}>
            <span className={`${styles.libraryHeadingIcon} ${LIBRARY_TONE_CLASS[tone]}`} aria-hidden>
                {icon}
            </span>
            <div className={styles.libraryHeadingCopy}>
                <h2 id={id}>{title}</h2>
                <p>{description}</p>
            </div>
            <div className={styles.libraryHeadingAside}>
                {meta ? <span className={styles.metaText}>{meta}</span> : null}
                {actions ? <div className={styles.libraryHeadingActions}>{actions}</div> : null}
            </div>
        </div>
    );
}
