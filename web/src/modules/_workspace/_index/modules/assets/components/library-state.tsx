import { SearchErrorIcon } from "tdesign-icons-react";
import { Button, Loading } from "tdesign-react";

import styles from "../styles/assets-view.module.css";

type LibraryLoadingStateProps = {
    label: string;
};

export function LibraryLoadingState({ label }: LibraryLoadingStateProps) {
    return (
        <div aria-live="polite" className={styles.loadingState} role="status">
            <Loading loading size="22px" />
            <span>{label}</span>
        </div>
    );
}

type LibraryInlineErrorProps = {
    message: string;
    onRetry: () => void;
    retrying?: boolean;
};

export function LibraryInlineError({ message, onRetry, retrying = false }: LibraryInlineErrorProps) {
    return (
        <div className={styles.errorNotice} role="alert">
            <span aria-hidden className={styles.errorIcon}>
                <SearchErrorIcon size={17} />
            </span>
            <span className={styles.errorCopy}>{message}</span>
            <Button loading={retrying} onClick={onRetry} size="small" variant="outline">
                重试
            </Button>
        </div>
    );
}

type LibraryPaginationProps = {
    hasNextPage: boolean;
    loading: boolean;
    onLoadMore: () => void;
};

export function LibraryPagination({ hasNextPage, loading, onLoadMore }: LibraryPaginationProps) {
    if (!hasNextPage) {
        return <div className={styles.endState}>已展示全部内容</div>;
    }

    return (
        <div className={styles.loadMore}>
            <Button loading={loading} onClick={onLoadMore} size="small" variant="outline">
                加载更多
            </Button>
        </div>
    );
}
