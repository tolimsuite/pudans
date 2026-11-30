import type { ReactNode } from "react";

import { SearchIcon } from "tdesign-icons-react";
import { Input, Radio, RadioGroup } from "tdesign-react";

import styles from "../styles/assets-view.module.css";

export type LibraryFilterOption = {
    label: ReactNode;
    value: string;
};

type LibraryFilterGroup = {
    label: string;
    onChange: (value: string) => void;
    options: readonly LibraryFilterOption[];
    value: string;
};

type LibraryToolbarProps = {
    filterGroups?: readonly LibraryFilterGroup[];
    keyword: string;
    onKeywordChange: (value: string) => void;
    searchPlaceholder: string;
};

export function LibraryToolbar({
    filterGroups = [],
    keyword,
    onKeywordChange,
    searchPlaceholder,
}: LibraryToolbarProps) {
    return (
        <div className={`${styles.toolbar} ${filterGroups.length === 0 ? styles.toolbarSearchOnly : ""}`}>
            {filterGroups.length > 0 ? (
                <div className={styles.filterGroups}>
                    {filterGroups.map((group) => (
                        <div aria-label={group.label} className={styles.filterGroup} key={group.label} role="group">
                            <span className={styles.filterGroupLabel}>{group.label}</span>
                            <RadioGroup
                                onChange={(value) => group.onChange(String(value))}
                                value={group.value}
                                variant="default-filled"
                            >
                                {group.options.map((option) => (
                                    <Radio.Button key={option.value} label={option.label} value={option.value} />
                                ))}
                            </RadioGroup>
                        </div>
                    ))}
                </div>
            ) : null}
            <div className={styles.searchBox}>
                <Input
                    clearable
                    onChange={(value) => onKeywordChange(String(value))}
                    placeholder={searchPlaceholder}
                    suffixIcon={<SearchIcon />}
                    value={keyword}
                />
            </div>
        </div>
    );
}
