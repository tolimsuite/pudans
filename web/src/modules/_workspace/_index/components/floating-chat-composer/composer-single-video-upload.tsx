import { AddIcon } from "tdesign-icons-react";
import { Button, Tooltip } from "tdesign-react";

import styles from "../../styles/floating-chat-composer.module.css";
import { ComposerUploadTile } from "./composer-upload-tile";

type ComposerSingleVideoUploadProps = {
    file: File | null;
    onSelectReference?: () => void;
    onSelect: () => void;
    referenceCount?: number;
    showReference?: boolean;
};

export function ComposerSingleVideoUpload({
    file,
    onSelect,
    onSelectReference,
    referenceCount = 0,
    showReference = false,
}: ComposerSingleVideoUploadProps) {
    return (
        <div className={styles.uploadGroup}>
            <ComposerUploadTile file={file} label="视频" mediaType="video" onSelect={onSelect} />
            {showReference && onSelectReference ? (
                <Tooltip content="上传参考图片或音频">
                    <Button
                        aria-label="上传参考图片或音频"
                        className={styles.uploadButton}
                        onClick={onSelectReference}
                        shape="square"
                        type="button"
                        variant="text"
                    >
                        <span className={styles.uploadIcon}>
                            <AddIcon size={24} />
                            {referenceCount > 0 ? <span className={styles.uploadCount}>{referenceCount}</span> : null}
                        </span>
                    </Button>
                </Tooltip>
            ) : null}
        </div>
    );
}
