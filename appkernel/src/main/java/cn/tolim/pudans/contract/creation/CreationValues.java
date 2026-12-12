package cn.tolim.pudans.contract.creation;

import java.util.Set;

public final class CreationValues {

    public static final String ASSET_STATUS_ACTIVE = "active";

    public static final String ASSET_STATUS_DELETED = "deleted";

    public static final Set<String> ASSET_KINDS = Set.of("image", "video", "audio", "document", "other");

    public static final Set<String> ASSET_SOURCES = Set.of("creation", "chat", "upload");

    public static final String CONTENT_STATUS_DRAFT = "draft";

    public static final String CONTENT_STATUS_SUBMITTED = "submitted";

    public static final String CONTENT_STATUS_APPROVED = "approved";

    public static final String CONTENT_STATUS_REJECTED = "rejected";

    public static final String CONTENT_STATUS_PUBLISHED = "published";

    public static final String CONTENT_STATUS_ARCHIVED = "archived";

    public static final String VISIBILITY_PRIVATE = "private";

    public static final String VISIBILITY_PUBLIC = "public";

    public static final Set<String> SUBJECT_KINDS = Set.of("character", "product", "scene", "style");

    public static final String SUBJECT_STATUS_ACTIVE = "active";

    public static final String SUBJECT_STATUS_ARCHIVED = "archived";

    public static final String VOICE_KIND_SYSTEM = "SYSTEM";

    public static final String VOICE_KIND_CLONED = "CLONED";

    public static final String VOICE_KIND_DESIGNED = "DESIGNED";

    public static final Set<String> VOICE_KINDS =
            Set.of(VOICE_KIND_SYSTEM, VOICE_KIND_CLONED, VOICE_KIND_DESIGNED);

    public static final String VOICE_PROVIDER_QWEN = "qwen";

    public static final String VOICE_STATUS_PENDING = "PENDING";

    public static final String VOICE_STATUS_ACTIVE = "ACTIVE";

    public static final String VOICE_STATUS_REJECTED = "REJECTED";

    public static final String VOICE_STATUS_DISABLED = "DISABLED";

    public static final String VOICE_STATUS_ARCHIVED = "ARCHIVED";

    public static final Set<String> VOICE_STATUSES =
            Set.of(
                    VOICE_STATUS_PENDING,
                    VOICE_STATUS_ACTIVE,
                    VOICE_STATUS_REJECTED,
                    VOICE_STATUS_DISABLED,
                    VOICE_STATUS_ARCHIVED);

    public static final String INTERACTION_LIKE = "like";

    public static final String INTERACTION_VIEW = "view";

    public static final String INTERACTION_FAVORITE = "favorite";

    public static final String INTERACTION_SHARE = "share";

    public static final String INTERACTION_REPORT = "report";

    public static final String SUBMISSION_STATUS_SUBMITTED = "submitted";

    public static final String SUBMISSION_STATUS_APPROVED = "approved";

    public static final String SUBMISSION_STATUS_REJECTED = "rejected";

    private CreationValues() {}
}
