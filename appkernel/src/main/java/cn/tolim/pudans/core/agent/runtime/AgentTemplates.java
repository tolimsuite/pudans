package cn.tolim.pudans.core.agent.runtime;

import cn.tolim.pudans.contract.agent.AgentTemplate;
import cn.tolim.pudans.contract.agent.dto.AgentTemplatePage;
import cn.tolim.pudans.contract.agent.dto.AgentTemplateReuseDraft;
import cn.tolim.pudans.contract.agent.dto.AgentTemplateWriteRequest;
import cn.tolim.pudans.core.risk.RiskDecision;
import cn.tolim.pudans.core.risk.RiskGuard;
import cn.tolim.pudans.infra.contract.utils.JsonParseException;
import cn.tolim.pudans.infra.contract.utils.JsonUtils;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.agent.AgentRunRepository;
import cn.tolim.pudans.infra.r2dbc.agent.AgentTemplateStore;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import com.fasterxml.jackson.core.type.TypeReference;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;

@Service
@RequiredArgsConstructor
public class AgentTemplates {

    private static final int NAME_LIMIT = 120;

    private static final int DESCRIPTION_LIMIT = 2000;

    private static final int PROMPT_LIMIT = 32_000;

    private static final int CODE_LIMIT = 64_000;

    private static final int MODEL_SETTINGS_LIMIT = 65_536;

    private static final int MAX_ACTIVE_PER_OWNER = 100;

    private static final int MAX_ACTIVE_PER_WORKSPACE = 1000;

    private static final int MAX_CREATES_PER_WINDOW = 10;

    private static final Duration CREATE_WINDOW = Duration.ofMinutes(1);

    private static final String RISK_SCENE = "agent-template";

    // 模板创建按平台策略免扣费，客户端请求不能携带或覆盖计费字段。
    private static final String CREATE_BILLING_MODE = AgentTemplate.BILLING_MODE_FREE;

    private static final BigDecimal CREATE_INTERNAL_COST = BigDecimal.ZERO;

    private static final Pattern ENVIRONMENT_TYPE =
            Pattern.compile("[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}");

    private static final Set<String> KINDS = Set.of(
            AgentTemplate.KIND_SCRIPT,
            AgentTemplate.KIND_PROMPT,
            AgentTemplate.KIND_MODEL_PARAMS,
            AgentTemplate.KIND_COMPOSITE);

    private static final Set<String> VISIBILITIES = Set.of(
            AgentTemplate.VISIBILITY_PRIVATE,
            AgentTemplate.VISIBILITY_WORKSPACE);

    private static final TypeReference<Map<String, Object>> SETTINGS = new TypeReference<>() {};

    private final AgentTemplateStore templates;

    private final AgentSessions sessions;

    private final AgentRunRepository runs;

    private final RiskGuard riskGuard;

    private Clock clock = Clock.systemUTC();

    // 列表只查询当前用户和当前工作区的活跃模板。
    public Mono<AgentTemplatePage> list(RequestIdentity identity, int limit) {
        var pageSize = AgentSessions.normalizeLimit(limit);
        return templates
                .listActive(identity.ownerId(), identity.workspaceId(), pageSize)
                .collectList()
                .map(items -> new AgentTemplatePage(items, pageSize));
    }

    // 读取模板前同时校验用户和工作区归属。
    public Mono<AgentTemplate> view(RequestIdentity identity, UUID templateId) {
        return require(identity, templateId);
    }

    // 创建模板只保存配置，不产生生成任务和配额预占。
    public Mono<AgentTemplate> create(
            RequestIdentity identity, AgentTemplateWriteRequest request) {
        return Mono.defer(() -> {
            var content = validateCreate(request);
            var now = now();
            return enforceCreatePolicy(identity, now)
                    .then(validateSourceRun(identity, content.sourceRunId()))
                    .then(Mono.defer(() -> templates.insert(template(identity, content, now))));
        });
    }

    // 更新使用客户端版本号做乐观并发控制，并保留服务端计费字段。
    public Mono<AgentTemplate> update(
            RequestIdentity identity, UUID templateId, AgentTemplateWriteRequest request) {
        return Mono.defer(() -> {
            if (request == null || request.version() == null) {
                return Mono.error(new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "agent-template-version-required",
                        "更新模板必须提供版本号。"));
            }
            return require(identity, templateId).flatMap(existing -> {
                if (!AgentTemplate.STATUS_ACTIVE.equals(existing.status())) {
                    return Mono.error(archivedConflict());
                }
                if (existing.version() != request.version()) {
                    return Mono.error(versionConflict());
                }
                var content = merge(existing, request);
                return validateSourceRun(identity, content.sourceRunId())
                        .then(Mono.defer(() -> templates.update(
                                        updated(existing, content, now()), existing.version())
                                .switchIfEmpty(Mono.defer(() -> Mono.error(versionConflict())))));
            });
        });
    }

    // 归档保留内容，只切换状态并推进版本。
    public Mono<AgentTemplate> archive(RequestIdentity identity, UUID templateId) {
        return require(identity, templateId).flatMap(existing -> {
            if (AgentTemplate.STATUS_ARCHIVED.equals(existing.status())) {
                return Mono.error(archivedConflict());
            }
            return templates
                    .archive(
                            templateId,
                            identity.ownerId(),
                            identity.workspaceId(),
                            existing.version(),
                            now())
                    .switchIfEmpty(Mono.defer(() -> Mono.error(versionConflict())));
        });
    }

    // 复用返回可编辑草稿，模板读取和复用本身不计费。
    public Mono<AgentTemplateReuseDraft> reuse(RequestIdentity identity, UUID templateId) {
        return require(identity, templateId).flatMap(existing -> {
            if (!AgentTemplate.STATUS_ACTIVE.equals(existing.status())) {
                return Mono.error(archivedConflict());
            }
            var reusedAt = now();
            return Mono.just(reuseDraft(existing, reusedAt));
        });
    }

    // 跨用户或跨工作区统一返回不存在，避免泄露资源存在性。
    public Mono<AgentTemplate> require(RequestIdentity identity, UUID templateId) {
        if (templateId == null) {
            return Mono.error(notFound());
        }
        return templates
                .findOwned(templateId, identity.ownerId(), identity.workspaceId())
                .switchIfEmpty(Mono.error(AgentTemplates::notFound));
    }

    // 创建前先过风控，再检查窗口与容量限制。
    private Mono<Void> enforceCreatePolicy(RequestIdentity identity, Instant now) {
        var subject = identity.ownerId() + ":" + identity.workspaceId();
        return riskGuard
                .evaluate(RISK_SCENE, subject)
                .defaultIfEmpty(RiskDecision.permit())
                .onErrorMap(error -> new ApiException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "agent-template-risk-check-unavailable",
                        "模板风控检查暂时不可用。",
                        error))
                .flatMap(decision -> decision.allowed()
                        ? enforceLimits(identity, now)
                        : Mono.error(rateLimited()));
    }

    // 同时限制短时创建量、工作区总量与个人总量。
    private Mono<Void> enforceLimits(RequestIdentity identity, Instant now) {
        return Mono.zip(
                        templates.countCreatedAfter(
                                identity.ownerId(), identity.workspaceId(), now.minus(CREATE_WINDOW)),
                        templates.countActiveInWorkspace(identity.workspaceId()),
                        templates.countActiveOwned(identity.ownerId(), identity.workspaceId()))
                .flatMap(counts -> {
                    if (counts.getT1() >= MAX_CREATES_PER_WINDOW) {
                        return Mono.error(rateLimited());
                    }
                    if (counts.getT2() >= MAX_ACTIVE_PER_WORKSPACE) {
                        return Mono.error(capacityLimited("工作区模板数量已达上限。"));
                    }
                    if (counts.getT3() >= MAX_ACTIVE_PER_OWNER) {
                        return Mono.error(capacityLimited("个人模板数量已达上限。"));
                    }
                    return Mono.empty();
                });
    }

    // 来源运行必须属于当前身份，否则按不存在处理。
    private Mono<Void> validateSourceRun(RequestIdentity identity, UUID sourceRunId) {
        if (sourceRunId == null) {
            return Mono.empty();
        }
        return runs.findById(sourceRunId)
                .switchIfEmpty(Mono.error(AgentTemplates::sourceRunNotFound))
                .flatMap(run -> sessions.require(identity, run.getSessionId()))
                .onErrorMap(
                        ApiException.class,
                        error -> error.getCode().equals("agent-template-source-run-not-found")
                                ? error
                                : sourceRunNotFound())
                .then();
    }

    // 创建请求逐字段归一化，类型与内容必须匹配。
    private ValidatedContent validateCreate(AgentTemplateWriteRequest request) {
        if (request == null) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "agent-template-body-required",
                    "模板内容不能为空。");
        }
        var kind = normalizeKind(request.kind());
        var name = normalizeName(request.name());
        var prompt = normalizeText(request.prompt(), PROMPT_LIMIT, "agent-template-prompt-too-long", "模板提示词");
        var code = normalizeText(request.code(), CODE_LIMIT, "agent-template-code-too-long", "模板代码");
        var settings = normalizeSettings(request.modelSettings());
        validateKindContent(kind, prompt, code, settings);
        return new ValidatedContent(
                name,
                normalizeDescription(request.description()),
                kind,
                prompt,
                code,
                settings,
                normalizeEnvironmentType(request.environmentType()),
                request.sourceRunId(),
                normalizeVisibility(request.visibility()));
    }

    // 更新只覆盖显式传入字段，未传字段保留原值。
    private ValidatedContent merge(
            AgentTemplate existing, AgentTemplateWriteRequest request) {
        var kind = request.kind() == null ? existing.kind() : normalizeKind(request.kind());
        var name = request.name() == null ? existing.name() : normalizeName(request.name());
        var prompt = request.prompt() == null
                ? existing.prompt()
                : normalizeText(
                        request.prompt(), PROMPT_LIMIT, "agent-template-prompt-too-long", "模板提示词");
        var code = request.code() == null
                ? existing.code()
                : normalizeText(
                        request.code(), CODE_LIMIT, "agent-template-code-too-long", "模板代码");
        var settings = request.modelSettings() == null
                ? existing.modelSettings()
                : normalizeSettings(request.modelSettings());
        var description = request.description() == null
                ? existing.description()
                : normalizeDescription(request.description());
        var environmentType = request.environmentType() == null
                ? existing.environmentType()
                : normalizeEnvironmentType(request.environmentType());
        var sourceRunId = request.sourceRunId() == null
                ? existing.sourceRunId()
                : request.sourceRunId();
        var visibility = request.visibility() == null
                ? existing.visibility()
                : normalizeVisibility(request.visibility());
        validateKindContent(kind, prompt, code, settings);
        return new ValidatedContent(
                name,
                description,
                kind,
                prompt,
                code,
                settings,
                environmentType,
                sourceRunId,
                visibility);
    }

    // 新建模板固定为免费计费，避免复用产生内部成本。
    private static AgentTemplate template(
            RequestIdentity identity, ValidatedContent content, Instant now) {
        return new AgentTemplate(
                UUID.randomUUID(),
                identity.ownerId(),
                identity.workspaceId(),
                content.name(),
                content.description(),
                content.kind(),
                content.prompt(),
                content.code(),
                content.modelSettings(),
                content.environmentType(),
                content.sourceRunId(),
                content.visibility(),
                AgentTemplate.STATUS_ACTIVE,
                1,
                CREATE_BILLING_MODE,
                CREATE_INTERNAL_COST,
                now,
                now);
    }

    // 更新保留标识、版本与创建时间，只替换可编辑字段。
    private static AgentTemplate updated(
            AgentTemplate existing, ValidatedContent content, Instant now) {
        return new AgentTemplate(
                existing.id(),
                existing.ownerId(),
                existing.workspaceId(),
                content.name(),
                content.description(),
                content.kind(),
                content.prompt(),
                content.code(),
                content.modelSettings(),
                content.environmentType(),
                content.sourceRunId(),
                content.visibility(),
                existing.status(),
                existing.version(),
                existing.billingMode(),
                existing.internalCost(),
                existing.createdAt(),
                now);
    }

    // 复用草稿复制模板内容并标记复用时间，不落新模板。
    private static AgentTemplateReuseDraft reuseDraft(
            AgentTemplate template, Instant reusedAt) {
        return new AgentTemplateReuseDraft(
                template.id(),
                template.ownerId(),
                template.workspaceId(),
                template.name(),
                template.description(),
                template.kind(),
                template.prompt(),
                template.code(),
                template.modelSettings(),
                template.environmentType(),
                template.sourceRunId(),
                template.visibility(),
                template.version(),
                template.billingMode(),
                template.internalCost(),
                reusedAt);
    }

    // 不同模板类型要求不同内容，避免保存空模板。
    private static void validateKindContent(
            String kind, String prompt, String code, Map<String, Object> settings) {
        switch (kind) {
            case AgentTemplate.KIND_PROMPT -> requireContent(
                    StringUtils.hasText(prompt),
                    "agent-template-prompt-required",
                    "提示词模板必须包含提示词。");
            case AgentTemplate.KIND_SCRIPT -> requireContent(
                    StringUtils.hasText(code),
                    "agent-template-code-required",
                    "脚本模板必须包含代码。");
            case AgentTemplate.KIND_MODEL_PARAMS -> requireContent(
                    settings != null && !settings.isEmpty(),
                    "agent-template-model-settings-required",
                    "模型参数模板必须包含模型参数。");
            case AgentTemplate.KIND_COMPOSITE -> requireContent(
                    StringUtils.hasText(prompt) || StringUtils.hasText(code)
                            || (settings != null && !settings.isEmpty()),
                    "agent-template-content-required",
                    "组合模板必须包含提示词、代码或模型参数。");
            default -> throw new IllegalStateException("unreachable template kind");
        }
    }

    // 必填内容缺失时返回统一 400。
    private static void requireContent(boolean present, String code, String message) {
        if (!present) {
            throw new ApiException(HttpStatus.BAD_REQUEST, code, message);
        }
    }

    // 名称必填并限长，防止异常输入破坏列表展示。
    private static String normalizeName(String name) {
        if (!StringUtils.hasText(name)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "agent-template-name-required",
                    "模板名称不能为空。");
        }
        var trimmed = name.trim();
        if (trimmed.length() > NAME_LIMIT) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "agent-template-name-too-long",
                    "模板名称不能超过 120 个字符。");
        }
        return trimmed;
    }

    // 类型统一小写与下划线，非法值直接拒绝。
    private static String normalizeKind(String kind) {
        if (!StringUtils.hasText(kind)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "agent-template-kind-required",
                    "模板类型不能为空。");
        }
        var normalized = kind.trim().toLowerCase().replace('-', '_');
        if (!KINDS.contains(normalized)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "agent-template-kind-invalid",
                    "模板类型必须是 script、prompt、model_params 或 composite。");
        }
        return normalized;
    }

    // 可见性默认私有，只接受私有与工作区两种。
    private static String normalizeVisibility(String visibility) {
        if (!StringUtils.hasText(visibility)) {
            return AgentTemplate.VISIBILITY_PRIVATE;
        }
        var normalized = visibility.trim().toLowerCase();
        if (!VISIBILITIES.contains(normalized)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "agent-template-visibility-invalid",
                    "模板可见性必须是 private 或 workspace。");
        }
        return normalized;
    }

    // 环境类型可选，但格式必须符合约定。
    private static String normalizeEnvironmentType(String environmentType) {
        if (!StringUtils.hasText(environmentType)) {
            return null;
        }
        var trimmed = environmentType.trim();
        if (!ENVIRONMENT_TYPE.matcher(trimmed).matches()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "agent-template-environment-invalid",
                    "模板环境类型格式无效。");
        }
        return trimmed;
    }

    // 描述可选，空白值归一为空。
    private static String normalizeDescription(String description) {
        if (!StringUtils.hasText(description)) {
            return null;
        }
        var trimmed = description.trim();
        if (trimmed.length() > DESCRIPTION_LIMIT) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "agent-template-description-too-long",
                    "模板描述不能超过 2000 个字符。");
        }
        return trimmed;
    }

    // 可选长文本统一去空白并限长。
    private static String normalizeText(
            String value, int limit, String code, String label) {
        if (!StringUtils.hasText(value)) {
            return null;
        }
        var trimmed = value.trim();
        if (trimmed.length() > limit) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    code,
                    label + "超过允许长度。");
        }
        return trimmed;
    }

    // 模型参数先序列化再限长，保证存储的是合法 JSON 对象。
    private static Map<String, Object> normalizeSettings(Map<String, Object> settings) {
        if (settings == null) {
            return Map.of();
        }
        try {
            var json = JsonUtils.objectToJson(settings);
            if (json.length() > MODEL_SETTINGS_LIMIT) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "agent-template-model-settings-too-large",
                        "模型参数字符串超过允许长度。");
            }
            return Collections.unmodifiableMap(JsonUtils.jsonToObject(json, SETTINGS));
        } catch (JsonParseException error) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "agent-template-model-settings-invalid",
                    "模型参数必须是有效的 JSON 对象。",
                    error);
        }
    }

    // 统一使用注入时钟。
    private Instant now() {
        return clock.instant();
    }

    // 测试注入固定时钟。
    void setClock(Clock clock) {
        this.clock = clock;
    }

    // 跨用户访问统一返回不存在，避免泄露资源存在性。
    private static ApiException notFound() {
        return new ApiException(
                HttpStatus.NOT_FOUND, "agent-template-not-found", "模板不存在。");
    }

    // 来源运行缺失与越权共用同一错误，避免泄露归属。
    private static ApiException sourceRunNotFound() {
        return new ApiException(
                HttpStatus.NOT_FOUND,
                "agent-template-source-run-not-found",
                "模板来源运行不存在。");
    }

    // 归档模板保留内容，但禁止继续修改或复用。
    private static ApiException archivedConflict() {
        return new ApiException(
                HttpStatus.CONFLICT,
                "agent-template-archived",
                "已归档模板不能继续修改或复用。");
    }

    // 版本冲突要求调用方重新读取，避免覆盖他人修改。
    private static ApiException versionConflict() {
        return new ApiException(
                HttpStatus.CONFLICT,
                "agent-template-version-conflict",
                "模板已被其他请求修改，请重新读取。");
    }

    // 创建过于频繁时返回 429，提示稍后重试。
    private static ApiException rateLimited() {
        return new ApiException(
                HttpStatus.TOO_MANY_REQUESTS,
                "agent-template-rate-limited",
                "模板创建过于频繁，请稍后重试。");
    }

    // 容量上限按工作区与个人分别返回具体提示。
    private static ApiException capacityLimited(String message) {
        return new ApiException(
                HttpStatus.CONFLICT,
                "agent-template-capacity-limit",
                message);
    }

    private record ValidatedContent(
            String name,
            String description,
            String kind,
            String prompt,
            String code,
            Map<String, Object> modelSettings,
            String environmentType,
            UUID sourceRunId,
            String visibility) {}
}
