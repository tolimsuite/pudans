package cn.tolim.pudans.core.creation.content;

import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.contract.creation.GenerationTask;
import cn.tolim.pudans.contract.creation.Template;
import cn.tolim.pudans.contract.creation.dto.TemplateFeed;
import cn.tolim.pudans.contract.creation.dto.TemplateDraftRequest;
import cn.tolim.pudans.contract.creation.dto.TemplateReviewRequest;
import cn.tolim.pudans.core.creation.archive.Assets;
import cn.tolim.pudans.core.creation.provider.GenerationModelCatalog;
import cn.tolim.pudans.core.creation.provider.GenerationParameterSchema;
import cn.tolim.pudans.core.creation.task.GenerationTasks;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.creation.CreationCursor;
import cn.tolim.pudans.infra.r2dbc.creation.TemplateRepository;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

@Service
@RequiredArgsConstructor
public class Templates {

    private static final String EMPTY_STATE = "暂无公开模板。";

    private static final String ALL_EMPTY_STATE = "暂无模板。";

    private static final int REVIEW_NOTE_MAX_LENGTH = 2000;

    private static final Set<String> TEMPLATE_STATUSES = Set.of(
            CreationValues.CONTENT_STATUS_DRAFT,
            CreationValues.CONTENT_STATUS_SUBMITTED,
            CreationValues.CONTENT_STATUS_APPROVED,
            CreationValues.CONTENT_STATUS_REJECTED,
            CreationValues.CONTENT_STATUS_PUBLISHED,
            CreationValues.CONTENT_STATUS_ARCHIVED);

    private final TemplateRepository templates;

    private final GenerationTasks generationTasks;

    private final Assets assets;

    private final ContentCategories categories;

    private final GenerationModelCatalog models;

    private Clock clock = Clock.systemUTC();

    // 公开模板流只返回已上架内容，并按发布时间游标翻页。
    public Mono<TemplateFeed> feed(
            RequestIdentity identity,
            String q,
            String categoryKey,
            String mediaType,
            String cursor,
            Integer requestedLimit) {
        return Mono.defer(() -> {
            var normalizedMediaType =
                    ContentMediaTypes.normalizeFilter(mediaType, "template-media-type-invalid");
            var limit = CreationCursor.limit(requestedLimit);
            var position = CreationCursor.decode(cursor, "template-cursor-invalid");
            return templates
                    .feed(
                            q,
                            ContentCategories.normalize(categoryKey),
                            normalizedMediaType,
                            position,
                            limit + 1)
                    .map(fetched -> {
                        var publicItems = fetched.stream()
                                .filter(template -> ContentVisibility.isPublicPublished(
                                        template.status(),
                                        template.visibility(),
                                        template.publishedAt()))
                                .map(Templates::publicView)
                                .toList();
                        return page(
                                publicItems,
                                fetched.size() > limit,
                                limit,
                                Template::publishedAt,
                                EMPTY_STATE);
                    });
        });
    }

    // 管理端模板列表支持状态筛选，游标基于更新时间。
    public Mono<TemplateFeed> allFeed(
            String q,
            String categoryKey,
            String mediaType,
            String status,
            String cursor,
            Integer requestedLimit) {
        return Mono.defer(() -> {
            var normalizedMediaType =
                    ContentMediaTypes.normalizeFilter(mediaType, "template-media-type-invalid");
            var normalizedStatus = normalizeStatusFilter(status);
            var limit = CreationCursor.limit(requestedLimit);
            var position = CreationCursor.decode(cursor, "template-cursor-invalid");
            return templates
                    .allFeed(
                            q,
                            ContentCategories.normalize(categoryKey),
                            normalizedMediaType,
                            normalizedStatus,
                            position,
                            limit + 1)
                    .map(fetched -> page(
                            fetched,
                            fetched.size() > limit,
                            limit,
                            Template::updatedAt,
                            ALL_EMPTY_STATE));
        });
    }

    // 我的模板流按 owner 和空间隔离，避免跨工作区读取。
    public Mono<TemplateFeed> ownedFeed(
            RequestIdentity identity,
            String mediaType,
            String status,
            String cursor,
            Integer requestedLimit) {
        return Mono.defer(() -> {
            var normalizedMediaType =
                    ContentMediaTypes.normalizeFilter(mediaType, "template-media-type-invalid");
            var normalizedStatus = normalizeStatusFilter(status);
            var limit = CreationCursor.limit(requestedLimit);
            var position = CreationCursor.decode(cursor, "template-cursor-invalid");
            return templates
                    .ownedFeed(
                            identity.ownerId(),
                            identity.workspaceId(),
                            normalizedMediaType,
                            normalizedStatus,
                            position,
                            limit + 1)
                    .map(fetched -> page(
                            fetched,
                            fetched.size() > limit,
                            limit,
                            Template::updatedAt,
                            ALL_EMPTY_STATE));
        });
    }

    // 公开详情脱敏归属字段，私有模板仅归属者可见。
    public Mono<Template> view(RequestIdentity identity, UUID templateId) {
        return templates
                .findById(templateId)
                .filter(template -> ContentVisibility.isPublicPublished(
                                template.status(),
                                template.visibility(),
                                template.publishedAt())
                        || ContentVisibility.owns(
                                template.ownerId(), template.workspaceId(), identity))
                .map(template -> ContentVisibility.owns(
                                template.ownerId(), template.workspaceId(), identity)
                        ? template
                        : publicView(template))
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.NOT_FOUND, "template-not-found", "模板不存在。")));
    }

    // 模板草稿只信任服务端生成记录和已登记的结果资产。
    public Mono<Template> draft(RequestIdentity identity, TemplateDraftRequest request) {
        if (request == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "template-draft-body-required",
                    "模板草稿内容不能为空。"));
        }
        if (request.generationTaskId() == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "template-generation-task-required",
                    "必须选择一条已完成的生成记录。"));
        }
        if (request.resultAssetId() == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "template-result-asset-required",
                    "必须选择一个生成结果。"));
        }
        if (!org.springframework.util.StringUtils.hasText(request.title())) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "template-title-required", "模板标题不能为空。"));
        }
        var title = request.title().trim();
        if (title.length() > 512) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "template-title-too-long", "模板标题不能超过 512 个字符。"));
        }
        var categoryKey = ContentCategories.normalize(request.categoryKey());
        return categories
                .validate(categoryKey)
                .then(Mono.defer(() -> generationTasks.requireOwned(identity, request.generationTaskId())))
                .flatMap(task -> requireSucceeded(task)
                        .then(Mono.defer(() -> requireResultAsset(
                                identity, task, request.resultAssetId())))
                        .then(Mono.defer(() -> requireParameterSchema(task)))
                        .flatMap(schema -> templates.insert(draft(
                                identity, task, request, title, categoryKey, schema))));
    }

    // 提交人和工作区必须同时匹配，跨归属统一隐藏。
    public Mono<Template> submit(RequestIdentity identity, UUID templateId) {
        return requireOwned(identity, templateId).flatMap(template -> {
            if (!CreationValues.CONTENT_STATUS_DRAFT.equals(template.status())
                    && !CreationValues.CONTENT_STATUS_REJECTED.equals(template.status())) {
                return Mono.error(reviewConflict(
                        "template-not-draft", "只有草稿或已驳回模板可以提交审核。"));
            }
            return templates.updateStatus(
                    template.id(),
                    CreationValues.CONTENT_STATUS_SUBMITTED,
                    CreationValues.VISIBILITY_PRIVATE,
                    null,
                    now());
        });
    }

    // 审核通过只改变审核状态，上架时才公开。
    public Mono<Template> approve(UUID templateId) {
        return require(templateId).flatMap(template -> {
            if (!CreationValues.CONTENT_STATUS_SUBMITTED.equals(template.status())) {
                return Mono.error(reviewConflict("template-not-submitted", "只有已提交模板可以审核。"));
            }
            return templates.updateStatus(
                    template.id(),
                    CreationValues.CONTENT_STATUS_APPROVED,
                    template.visibility(),
                    null,
                    now());
        });
    }

    // 审核拒绝模板保持私有，并把审核意见写入既有元数据。
    public Mono<Template> reject(UUID templateId, TemplateReviewRequest request) {
        var reviewNote = normalizeReviewNote(request == null ? null : request.reviewNote());
        if (reviewNote != null && reviewNote.length() > REVIEW_NOTE_MAX_LENGTH) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "template-review-note-too-long",
                    "审核意见不能超过 2000 个字符。"));
        }
        return require(templateId).flatMap(template -> {
            if (!CreationValues.CONTENT_STATUS_SUBMITTED.equals(template.status())) {
                return Mono.error(reviewConflict("template-not-submitted", "只有已提交模板可以审核。"));
            }
            return templates
                    .reject(template.id(), reviewNote, now())
                    .switchIfEmpty(Mono.error(
                            reviewConflict("template-not-submitted", "只有已提交模板可以审核。")));
        });
    }

    // 只有审核通过的模板允许上架。
    public Mono<Template> publish(UUID templateId) {
        return require(templateId).flatMap(template -> {
            if (!CreationValues.CONTENT_STATUS_APPROVED.equals(template.status())) {
                return Mono.error(reviewConflict("template-not-approved", "只有审核通过的模板可以上架。"));
            }
            var now = now();
            return templates.updateStatus(
                    template.id(),
                    CreationValues.CONTENT_STATUS_PUBLISHED,
                    CreationValues.VISIBILITY_PUBLIC,
                    now,
                    now);
        });
    }

    // 下架后保留审核通过状态，等待再次上架。
    public Mono<Template> unpublish(UUID templateId) {
        return require(templateId).flatMap(template -> {
            if (!CreationValues.CONTENT_STATUS_PUBLISHED.equals(template.status())) {
                return Mono.error(reviewConflict("template-not-published", "只有已上架模板可以下架。"));
            }
            return templates.updateStatus(
                    template.id(),
                    CreationValues.CONTENT_STATUS_APPROVED,
                    CreationValues.VISIBILITY_PRIVATE,
                    null,
                    now());
        });
    }

    // 发布中的模板必须先下架，避免归档后仍暴露公开内容。
    public Mono<Template> archive(UUID templateId) {
        return require(templateId).flatMap(template -> {
            if (CreationValues.CONTENT_STATUS_PUBLISHED.equals(template.status())) {
                return Mono.error(
                        reviewConflict("template-published-archive-conflict", "请先下架模板再归档。"));
            }
            if (CreationValues.CONTENT_STATUS_ARCHIVED.equals(template.status())) {
                return Mono.error(
                        reviewConflict("template-already-archived", "模板已经归档。"));
            }
            return templates.updateStatus(
                    template.id(),
                    CreationValues.CONTENT_STATUS_ARCHIVED,
                    CreationValues.VISIBILITY_PRIVATE,
                    null,
                    now());
        });
    }

    // 换分类先校验分类存在，避免写入悬空 category_key。
    public Mono<Template> moveCategory(UUID templateId, String requestedCategoryKey) {
        var categoryKey = ContentCategories.normalize(requestedCategoryKey);
        if (categoryKey == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "content-category-required", "必须选择目标分类。"));
        }
        return categories
                .validate(categoryKey)
                .then(Mono.defer(() -> require(templateId)))
                .flatMap(template -> templates.updateCategory(template.id(), categoryKey, now()));
    }

    // 前台模板操作要求同空间归属，越权按不存在处理。
    private Mono<Template> requireOwned(RequestIdentity identity, UUID templateId) {
        return templates
                .findById(templateId)
                .filter(template -> ContentVisibility.owns(
                        template.ownerId(), template.workspaceId(), identity))
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.NOT_FOUND, "template-not-found", "模板不存在。")));
    }

    private Mono<Template> require(UUID templateId) {
        return templates
                .findById(templateId)
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.NOT_FOUND, "template-not-found", "模板不存在。")));
    }

    private static ApiException reviewConflict(String code, String message) {
        return new ApiException(HttpStatus.CONFLICT, code, message);
    }

    // 审核意见去空白，空串按未填写处理。
    private static String normalizeReviewNote(String reviewNote) {
        return org.springframework.util.StringUtils.hasText(reviewNote) ? reviewNote.trim() : null;
    }

    // 空值表示不筛选，非法状态直接报错避免静默全量。
    private static String normalizeStatusFilter(String status) {
        if (!org.springframework.util.StringUtils.hasText(status)) {
            return null;
        }
        var normalized = status.trim().toLowerCase(Locale.ROOT);
        if (!TEMPLATE_STATUSES.contains(normalized)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "template-status-invalid", "模板状态无效。");
        }
        return normalized;
    }

    // 排序时间由调用方提供，游标必须与排序字段保持一致。
    private TemplateFeed page(
            List<Template> candidates,
            boolean hasMore,
            int limit,
            Function<Template, Instant> sortTime,
            String emptyState) {
        var items = candidates.size() > limit ? candidates.subList(0, limit) : candidates;
        var nextCursor = hasMore && !items.isEmpty()
                ? CreationCursor.encode(sortTime.apply(items.getLast()), items.getLast().id())
                : null;
        return new TemplateFeed(
                List.copyOf(items),
                nextCursor,
                limit,
                items.isEmpty() ? emptyState : null,
                now());
    }

    // 公开视图抹除归属与元数据，避免泄露模板所有者。
    private static Template publicView(Template template) {
        return new Template(
                template.id(),
                null,
                null,
                template.name(),
                template.title(),
                template.description(),
                template.mediaType(),
                template.categoryKey(),
                template.prompt(),
                template.settings(),
                template.parameterSchema(),
                template.coverAssetId(),
                template.tags(),
                Map.of(),
                template.status(),
                template.visibility(),
                template.publishedAt(),
                template.createdAt(),
                template.updatedAt());
    }

    // 只有成功且已登记结果的生成记录可以转模板。
    private static Mono<Void> requireSucceeded(GenerationTask task) {
        if (task.status() != GenerationTask.Status.SUCCEEDED) {
            return Mono.error(new ApiException(
                    HttpStatus.CONFLICT,
                    "template-generation-not-succeeded",
                    "只有成功完成的生成记录可以创建模板。"));
        }
        if (task.resultAssetIds().isEmpty()) {
            return Mono.error(new ApiException(
                    HttpStatus.CONFLICT,
                    "template-generation-results-missing",
                    "生成记录尚未登记可用的结果资产。"));
        }
        return Mono.empty();
    }

    // 结果资产必须属于该任务且有效，防止跨任务引用。
    private Mono<Void> requireResultAsset(
            RequestIdentity identity, GenerationTask task, UUID resultAssetId) {
        var belongsToTask = task.resultAssetIds().stream()
                .map(Templates::parseUuid)
                .anyMatch(resultAssetId::equals);
        if (!belongsToTask) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "template-result-asset-invalid",
                    "所选资产不是该生成记录的结果。"));
        }
        return assets.require(identity, resultAssetId).flatMap(asset -> {
            if (!Objects.equals(asset.generationTaskId(), task.id())
                    || !CreationValues.ASSET_STATUS_ACTIVE.equals(asset.status())) {
                return Mono.error(new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "template-result-asset-invalid",
                        "所选资产不是该生成记录的有效结果。"));
            }
            return Mono.empty();
        });
    }

    // 模型缺少参数能力或不支持该模式时拒绝建模板。
    private Mono<Map<String, Object>> requireParameterSchema(GenerationTask task) {
        return models.parameterSchema(task.modelId())
                .filter(schema -> !schema.isEmpty())
                .switchIfEmpty(Mono.error(reviewConflict(
                        "template-model-capability-unavailable",
                        "生成记录所用模型缺少参数能力声明，无法创建模板。")))
                .flatMap(schema -> {
                    var schemaReader = GenerationParameterSchema.of(schema, task.mediaType());
                    if (!schemaReader.supportedModes().contains(task.operation())) {
                        return Mono.error(reviewConflict(
                                "template-model-mode-unsupported",
                                "生成记录所用模型不支持该生成模式，无法创建模板。"));
                    }
                    return Mono.just(schema);
                });
    }

    // 新模板以草稿私有态创建，元数据记录来源任务与结果资产。
    private Template draft(
            RequestIdentity identity,
            GenerationTask task,
            TemplateDraftRequest request,
            String title,
            String categoryKey,
            Map<String, Object> parameterSchema) {
        var now = now();
        var metadata = new LinkedHashMap<String, Object>();
        metadata.put("generationTaskId", task.id().toString());
        metadata.put("resultAssetId", request.resultAssetId().toString());
        metadata.put("modelId", task.modelId().toString());
        return new Template(
                UUID.randomUUID(),
                identity.ownerId(),
                identity.workspaceId(),
                "template-" + UUID.randomUUID(),
                title,
                request.description(),
                task.mediaType().getCode(),
                categoryKey,
                task.prompt(),
                task.settings(),
                parameterSchema,
                request.resultAssetId(),
                normalizedTags(request.tags()),
                Map.copyOf(metadata),
                CreationValues.CONTENT_STATUS_DRAFT,
                CreationValues.VISIBILITY_PRIVATE,
                null,
                now,
                now);
    }

    // 标签去空白去重并保持输入顺序。
    private static List<String> normalizedTags(List<String> tags) {
        if (tags == null) {
            return List.of();
        }
        return tags.stream()
                .filter(org.springframework.util.StringUtils::hasText)
                .map(String::trim)
                .distinct()
                .toList();
    }

    // 历史脏数据可能不是合法 UUID，解析失败按缺失处理。
    private static UUID parseUuid(String value) {
        try {
            return UUID.fromString(value);
        } catch (RuntimeException error) {
            return null;
        }
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }

    private Instant now() {
        return clock.instant();
    }
}
