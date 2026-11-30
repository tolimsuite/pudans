package cn.tolim.pudans.core.creation.content;

import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.contract.creation.Subject;
import cn.tolim.pudans.contract.creation.dto.SubjectPage;
import cn.tolim.pudans.contract.creation.dto.SubjectUpsertRequest;
import cn.tolim.pudans.core.creation.archive.Assets;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.creation.CreationCursor;
import cn.tolim.pudans.infra.r2dbc.creation.SubjectRepository;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Clock;
import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;

@Service
@RequiredArgsConstructor
public class Subjects {

    private static final String EMPTY_STATE = "暂无主体。";

    private static final int NAME_MAX_LENGTH = 255;

    private static final int MAX_TAGS = 20;

    private static final int TAG_MAX_LENGTH = 64;

    private static final String DEFAULT_KIND = "character";

    private static final Set<String> VISIBILITIES = Set.of(
            CreationValues.VISIBILITY_PRIVATE, CreationValues.VISIBILITY_PUBLIC);

    private final SubjectRepository subjects;

    private final Assets assets;

    private Clock clock = Clock.systemUTC();

    // 主体创建默认私有，头像必须是当前用户可用的资产。
    public Mono<Subject> create(RequestIdentity identity, SubjectUpsertRequest request) {
        return validate(identity, request).flatMap(content -> {
            var now = now();
            return subjects
                    .insert(new Subject(
                            UUID.randomUUID(),
                            identity.ownerId(),
                            identity.workspaceId(),
                            content.name(),
                            content.description(),
                            content.kind(),
                            content.avatarAssetId(),
                            content.tags(),
                            content.metadata(),
                            CreationValues.SUBJECT_STATUS_ACTIVE,
                            content.visibility(),
                            now,
                            now))
                    .onErrorMap(DataIntegrityViolationException.class, error -> nameConflict());
        });
    }

    // 归档主体不可编辑，避免历史引用突然换名。
    public Mono<Subject> update(
            RequestIdentity identity, UUID subjectId, SubjectUpsertRequest request) {
        return validate(identity, request)
                .flatMap(content -> requireOwned(identity, subjectId).flatMap(existing -> {
                    if (CreationValues.SUBJECT_STATUS_ARCHIVED.equals(existing.status())) {
                        return Mono.error(new ApiException(
                                HttpStatus.CONFLICT, "subject-archived", "归档中的主体不能编辑。"));
                    }
                    return subjects
                            .update(new Subject(
                                    existing.id(),
                                    existing.ownerId(),
                                    existing.workspaceId(),
                                    content.name(),
                                    content.description(),
                                    content.kind(),
                                    content.avatarAssetId(),
                                    content.tags(),
                                    content.metadata(),
                                    existing.status(),
                                    content.visibility(),
                                    existing.createdAt(),
                                    now()))
                            .onErrorMap(
                                    DataIntegrityViolationException.class, error -> nameConflict());
                }));
    }

    // 归档只做软下架，保留引用关系供历史作品回溯。
    public Mono<Subject> archive(RequestIdentity identity, UUID subjectId) {
        return requireOwned(identity, subjectId)
                .flatMap(existing -> subjects
                        .archive(existing.id(), existing.ownerId(), existing.workspaceId(), now())
                        .switchIfEmpty(Mono.defer(() -> Mono.error(subjectNotFound()))));
    }

    public Mono<SubjectPage> mine(
            RequestIdentity identity, String cursor, Integer requestedLimit) {
        var limit = CreationCursor.limit(requestedLimit);
        var position = CreationCursor.decode(cursor, "subject-cursor-invalid");
        return subjects
                .listMine(identity.ownerId(), identity.workspaceId(), position, limit + 1)
                .map(fetched -> page(fetched, limit));
    }

    public Mono<SubjectPage> all(String cursor, Integer requestedLimit) {
        var limit = CreationCursor.limit(requestedLimit);
        var position = CreationCursor.decode(cursor, "subject-cursor-invalid");
        return subjects
                .listAll(position, limit + 1)
                .map(fetched -> page(fetched, limit));
    }

    private SubjectPage page(List<Subject> fetched, int limit) {
        var hasMore = fetched.size() > limit;
        var items = hasMore ? fetched.subList(0, limit) : fetched;
        var nextCursor = hasMore && !items.isEmpty()
                ? CreationCursor.encode(items.getLast().updatedAt(), items.getLast().id())
                : null;
        return new SubjectPage(
                List.copyOf(items),
                nextCursor,
                limit,
                items.isEmpty() ? EMPTY_STATE : null,
                now());
    }

    // 公开视图脱敏 owner 和 metadata，避免泄露内部归属。
    public Mono<Subject> view(RequestIdentity identity, UUID subjectId) {
        return subjects
                .findById(subjectId)
                .filter(subject -> ContentVisibility.isPublicActive(
                                subject.status(), subject.visibility())
                        || ContentVisibility.owns(
                                subject.ownerId(), subject.workspaceId(), identity))
                .map(subject -> ContentVisibility.owns(
                                subject.ownerId(), subject.workspaceId(), identity)
                        ? subject
                        : publicView(subject))
                .switchIfEmpty(Mono.error(subjectNotFound()));
    }

    // 公开视图抹除归属与元数据，避免泄露内部信息。
    private static Subject publicView(Subject subject) {
        return new Subject(
                subject.id(),
                null,
                null,
                subject.name(),
                subject.description(),
                subject.kind(),
                subject.avatarAssetId(),
                subject.tags(),
                Map.of(),
                subject.status(),
                subject.visibility(),
                subject.createdAt(),
                subject.updatedAt());
    }

    // 名称、类型、可见性、标签逐个校验，头像引用必须属于本人空间。
    private Mono<NormalizedSubject> validate(
            RequestIdentity identity, SubjectUpsertRequest request) {
        if (request == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "subject-body-required", "主体内容不能为空。"));
        }
        if (!StringUtils.hasText(request.name())) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "subject-name-required", "主体名称不能为空。"));
        }
        var name = request.name().trim();
        if (name.length() > NAME_MAX_LENGTH) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "subject-name-too-long",
                    "主体名称不能超过 255 个字符。"));
        }
        var kind = StringUtils.hasText(request.kind())
                ? request.kind().trim()
                : DEFAULT_KIND;
        if (!CreationValues.SUBJECT_KINDS.contains(kind)) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "subject-kind-invalid", "主体类型无效。"));
        }
        var visibility = StringUtils.hasText(request.visibility())
                ? request.visibility().trim()
                : CreationValues.VISIBILITY_PRIVATE;
        if (!VISIBILITIES.contains(visibility)) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "subject-visibility-invalid", "主体可见范围无效。"));
        }
        var rawTags = request.tags() == null ? List.<String>of() : request.tags();
        var tags = rawTags.stream()
                .filter(StringUtils::hasText)
                .map(String::trim)
                .distinct()
                .toList();
        if (tags.size() > MAX_TAGS) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "subject-tags-too-many", "主体标签不能超过 20 个。"));
        }
        if (tags.stream().anyMatch(tag -> tag.length() > TAG_MAX_LENGTH)) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "subject-tag-too-long", "主体标签不能超过 64 个字符。"));
        }
        var metadata = request.metadata() == null
                ? Map.<String, Object>of()
                : Collections.unmodifiableMap(new LinkedHashMap<>(request.metadata()));
        var normalized = new NormalizedSubject(
                name,
                StringUtils.hasText(request.description()) ? request.description().trim() : null,
                kind,
                request.avatarAssetId(),
                tags,
                metadata,
                visibility);
        return request.avatarAssetId() == null
                ? Mono.just(normalized)
                : assets.require(identity, request.avatarAssetId()).thenReturn(normalized);
    }

    // 前台编辑要求同空间归属，越权按不存在处理。
    private Mono<Subject> requireOwned(RequestIdentity identity, UUID subjectId) {
        return subjects
                .findById(subjectId)
                .filter(subject -> ContentVisibility.owns(
                        subject.ownerId(), subject.workspaceId(), identity))
                .switchIfEmpty(Mono.defer(() -> Mono.error(subjectNotFound())));
    }

    // 主体缺失统一 404，不区分越权与不存在。
    private static ApiException subjectNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "subject-not-found", "主体不存在。");
    }

    // 同名冲突统一 409，由唯一索引兜底并发。
    private static ApiException nameConflict() {
        return new ApiException(
                HttpStatus.CONFLICT, "subject-name-conflict", "同名主体已存在。");
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }

    private Instant now() {
        return clock.instant();
    }

    private record NormalizedSubject(
            String name,
            String description,
            String kind,
            UUID avatarAssetId,
            List<String> tags,
            Map<String, Object> metadata,
            String visibility) {}
}
