package cn.tolim.pudans.core.creation.content;

import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.contract.creation.VoiceProfile;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileCreateRequest;
import cn.tolim.pudans.contract.creation.dto.VoiceProfilePage;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileSystemCreateRequest;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileUpdateRequest;
import cn.tolim.pudans.contract.creation.dto.VoicePreviewRequest;
import cn.tolim.pudans.core.creation.archive.Assets;
import cn.tolim.pudans.core.creation.provider.VoiceProviderGateway;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.creation.CreationCursor;
import cn.tolim.pudans.infra.r2dbc.creation.VoiceRepository;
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
public class Voices {

    public static final String SYSTEM_OWNER_ID = "system";

    public static final String SYSTEM_WORKSPACE_ID = "system";

    private static final String EMPTY_STATE = "暂无音色。";

    private static final String PUBLIC_EMPTY_STATE = "暂无公开音色。";

    private static final int NAME_MAX_LENGTH = 255;

    private static final int CONSENT_REFERENCE_MAX_LENGTH = 255;

    private static final int DESIGN_PROMPT_MAX_LENGTH = 2000;

    private static final int PREVIEW_TEXT_MAX_LENGTH = 200;

    private static final String DEFAULT_PREVIEW_TEXT = "你好，这是一段语音试听。";

    private static final Set<String> PUBLIC_METADATA_KEYS =
            Set.of("language", "instruction", "sampleText", "durationMs");

    private static final Set<String> USER_KINDS =
            Set.of(CreationValues.VOICE_KIND_CLONED, CreationValues.VOICE_KIND_DESIGNED);

    private static final Set<String> VISIBILITIES = Set.of(
            CreationValues.VISIBILITY_PRIVATE, CreationValues.VISIBILITY_PUBLIC);

    private final VoiceRepository voices;

    private final Assets assets;

    private final VoiceProviderGateway provider;

    private Clock clock = Clock.systemUTC();

    // 个人音色按游标分页，保持与管理端一致的排序
    public Mono<VoiceProfilePage> mine(
            RequestIdentity identity, String cursor, Integer requestedLimit) {
        var limit = CreationCursor.limit(requestedLimit);
        var position = CreationCursor.decode(cursor, "voice-cursor-invalid");
        return voices
                .listMine(identity.ownerId(), identity.workspaceId(), position, limit + 1)
                .map(fetched -> page(fetched, limit, EMPTY_STATE));
    }

    // 公开库只返回启用且公开的音色
    public Mono<VoiceProfilePage> publicVoices(String cursor, Integer requestedLimit) {
        var limit = CreationCursor.limit(requestedLimit);
        var position = CreationCursor.decode(cursor, "voice-cursor-invalid");
        return voices
                .listPublic(position, limit + 1)
                .map(fetched -> fetched.stream().map(Voices::publicView).toList())
                .map(fetched -> page(fetched, limit, PUBLIC_EMPTY_STATE));
    }

    // 管理端全量列表，不附加归属过滤
    public Mono<VoiceProfilePage> all(String cursor, Integer requestedLimit) {
        var limit = CreationCursor.limit(requestedLimit);
        var position = CreationCursor.decode(cursor, "voice-cursor-invalid");
        return voices
                .listAll(position, limit + 1)
                .map(fetched -> page(fetched, limit, EMPTY_STATE));
    }

    // 先校验来源授权与厂商配置，再注册并落库
    public Mono<VoiceProfile> create(
            RequestIdentity identity, VoiceProfileCreateRequest request) {
        return validateCreateRequest(request)
                .flatMap(content -> validateUserVoiceSource(identity, content)
                        .then(validateProvider())
                        .then(Mono.defer(() -> provider.create(new VoiceProviderGateway.VoiceRegistration(
                                identity.workspaceId(),
                                content.name(),
                                content.kind(),
                                content.sourceAssetId(),
                                content.consentReference(),
                                content.designPrompt(),
                                content.metadata()))))
                        .flatMap(created -> insertCreated(identity, content, created)))
                .onErrorMap(
                        DataIntegrityViolationException.class,
                        ignored -> nameConflict());
    }

    // 自有音色看原值，公开音色脱敏后展示
    public Mono<VoiceProfile> view(RequestIdentity identity, UUID voiceId) {
        return voices
                .findById(voiceId)
                .filter(voice -> isPublicActive(voice)
                        || ContentVisibility.owns(
                                voice.ownerId(), voice.workspaceId(), identity))
                .map(voice -> ContentVisibility.owns(
                                voice.ownerId(), voice.workspaceId(), identity)
                        ? voice
                        : publicView(voice))
                .switchIfEmpty(Mono.error(voiceNotFound()));
    }

    // 合成前确认音色可访问、已启用且具备厂商标识
    public Mono<VoiceProfile> requireUsableForSpeech(
            RequestIdentity identity, UUID voiceId) {
        return Mono.defer(() -> {
            if (identity == null) {
                return Mono.error(new ApiException(
                        HttpStatus.UNAUTHORIZED,
                        "request-owner-missing",
                        "当前请求没有已认证用户。"));
            }
            if (voiceId == null) {
                return Mono.error(new ApiException(
                        HttpStatus.BAD_REQUEST, "voice-id-invalid", "音色标识无效。"));
            }
            return voices
                    .findById(voiceId)
                    .switchIfEmpty(Mono.error(voiceNotFound()))
                    .flatMap(voice -> {
                        var owned = ContentVisibility.owns(
                                voice.ownerId(), voice.workspaceId(), identity);
                        if (!owned && !isPublicActive(voice)) {
                            return Mono.error(voiceNotFound());
                        }
                        if (!CreationValues.VOICE_STATUS_ACTIVE.equals(voice.status())) {
                            return Mono.error(new ApiException(
                                    HttpStatus.CONFLICT,
                                    "voice-not-active",
                                    "只有已启用的音色可以用于语音生成。"));
                        }
                        if (!StringUtils.hasText(voice.providerModelId())
                                || !StringUtils.hasText(voice.providerVoiceId())) {
                            return Mono.error(new ApiException(
                                    HttpStatus.CONFLICT,
                                    "voice-provider-voice-missing",
                                    "音色缺少厂商模型或音色标识，无法用于语音生成。"));
                        }
                        return Mono.just(voice);
                    });
        });
    }

    // 试听使用当前可用音色和真实 TTS 合成，不写入音色数据。
    public Mono<VoiceProviderGateway.PreviewAudio> preview(
            RequestIdentity identity, UUID voiceId, VoicePreviewRequest request) {
        return requireUsableForSpeech(identity, voiceId).flatMap(voice -> {
            var requested = request == null ? null : request.text();
            var text = StringUtils.hasText(requested) ? requested.trim() : DEFAULT_PREVIEW_TEXT;
            if (text.length() > PREVIEW_TEXT_MAX_LENGTH) {
                return Mono.error(new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "voice-preview-text-too-long",
                        "试听文案不能超过 200 个字符。"));
            }
            var requestedLanguage = request == null ? null : request.language();
            var metadataLanguage = voice.metadata() == null ? null : voice.metadata().get("language");
            var language = StringUtils.hasText(requestedLanguage)
                    ? requestedLanguage.trim()
                    : metadataLanguage == null ? null : metadataLanguage.toString();
            return provider.preview(
                    voice.workspaceId(),
                    voice.providerModelId(),
                    voice.providerVoiceId(),
                    text,
                    language);
        });
    }

    // 用户更新限定自有音色
    public Mono<VoiceProfile> update(
            RequestIdentity identity, UUID voiceId, VoiceProfileUpdateRequest request) {
        return updateExisting(requireOwned(identity, voiceId), request);
    }

    // 管理端更新跳过归属校验，但保留内容校验
    public Mono<VoiceProfile> updateManaged(UUID voiceId, VoiceProfileUpdateRequest request) {
        return updateExisting(require(voiceId), request);
    }

    // 内容校验通过后才写入，唯一键冲突统一转为名称冲突。
    private Mono<VoiceProfile> updateExisting(
            Mono<VoiceProfile> existingVoice, VoiceProfileUpdateRequest request) {
        return validateUpdateRequest(request)
                .flatMap(content -> existingVoice.flatMap(existing ->
                        updateContent(existing, content)))
                .onErrorMap(
                        DataIntegrityViolationException.class,
                        ignored -> nameConflict());
    }

    // 归档是软删除，重复归档直接拒绝。
    public Mono<VoiceProfile> archive(RequestIdentity identity, UUID voiceId) {
        return requireOwned(identity, voiceId)
                .flatMap(this::archiveExisting);
    }

    // 管理端归档跳过归属校验，保留状态前置校验。
    public Mono<VoiceProfile> archiveManaged(UUID voiceId) {
        return require(voiceId).flatMap(this::archiveExisting);
    }

    // 物理删除只允许已归档或已停用的普通音色，并先清理供应商音色。
    public Mono<VoiceProfile> delete(RequestIdentity identity, UUID voiceId) {
        return requireOwned(identity, voiceId).flatMap(this::deleteExisting);
    }

    // 管理端删除同样保留系统音色保护。
    public Mono<VoiceProfile> deleteManaged(UUID voiceId) {
        return require(voiceId).flatMap(this::deleteExisting);
    }

    private Mono<VoiceProfile> archiveExisting(VoiceProfile existing) {
        if (CreationValues.VOICE_STATUS_ARCHIVED.equals(existing.status())) {
            return Mono.error(new ApiException(
                    HttpStatus.CONFLICT, "voice-archived", "音色已归档，无需重复归档。"));
        }
        return voices
                .archive(existing.id(), existing.ownerId(), existing.workspaceId(), now())
                .switchIfEmpty(Mono.defer(() -> Mono.error(voiceNotFound())));
    }

    private Mono<VoiceProfile> deleteExisting(VoiceProfile existing) {
        if (CreationValues.VOICE_KIND_SYSTEM.equals(existing.kind())) {
            return Mono.error(new ApiException(
                    HttpStatus.CONFLICT, "voice-system-delete-forbidden", "系统音色不能删除。"));
        }
        if (!CreationValues.VOICE_STATUS_ARCHIVED.equals(existing.status())
                && !CreationValues.VOICE_STATUS_DISABLED.equals(existing.status())) {
            return Mono.error(new ApiException(
                    HttpStatus.CONFLICT,
                    "voice-delete-state-invalid",
                    "请先归档或停用音色后再删除。"));
        }
        var providerDelete = StringUtils.hasText(existing.providerVoiceId())
                ? provider.delete(existing.workspaceId(), existing.providerVoiceId())
                : Mono.<Void>empty();
        return providerDelete
                .then(voices.delete(existing.id()))
                .flatMap(deleted -> deleted ? Mono.just(existing) : Mono.error(voiceNotFound()));
    }

    // 系统音色归属固定，供全租户共享
    public Mono<VoiceProfile> createSystem(VoiceProfileSystemCreateRequest request) {
        return validateSystemRequest(request)
                .flatMap(content -> {
                    var now = now();
                    return voices.insert(new VoiceProfile(
                            UUID.randomUUID(),
                            SYSTEM_OWNER_ID,
                            SYSTEM_WORKSPACE_ID,
                            content.name(),
                            CreationValues.VOICE_KIND_SYSTEM,
                            CreationValues.VOICE_PROVIDER_QWEN,
                            content.providerModelId(),
                            content.providerVoiceId(),
                            CreationValues.VOICE_STATUS_ACTIVE,
                            content.visibility(),
                            null,
                            content.consentReference(),
                            null,
                            content.metadata(),
                            now,
                            now,
                            now));
                })
                .onErrorMap(
                        DataIntegrityViolationException.class,
                        ignored -> nameConflict());
    }

    // 仅启用状态可公开，避免下架音色被重新上架
    public Mono<VoiceProfile> publish(UUID voiceId) {
        return require(voiceId)
                .flatMap(voice -> {
                    if (!CreationValues.VOICE_STATUS_ACTIVE.equals(voice.status())) {
                        return Mono.error(new ApiException(
                                HttpStatus.CONFLICT, "voice-not-active", "只有已启用的音色可以公开。"));
                    }
                    return voices
                            .publish(voice.id(), now())
                            .switchIfEmpty(Mono.error(new ApiException(
                                    HttpStatus.CONFLICT,
                                    "voice-not-active",
                                    "音色状态已变更，无法公开。")));
                });
    }

    // 停用后不能再用于合成或公开
    public Mono<VoiceProfile> disable(UUID voiceId) {
        return require(voiceId).flatMap(existing -> {
            if (CreationValues.VOICE_STATUS_DISABLED.equals(existing.status())) {
                return Mono.error(new ApiException(
                        HttpStatus.CONFLICT, "voice-disabled", "音色已停用，无需重复停用。"));
            }
            if (CreationValues.VOICE_STATUS_ARCHIVED.equals(existing.status())) {
                return Mono.error(new ApiException(
                        HttpStatus.CONFLICT, "voice-archived", "已归档的音色不能停用。"));
            }
            return voices
                    .disable(existing.id(), now())
                    .switchIfEmpty(Mono.error(voiceNotFound()));
        });
    }

    // 已停用或已归档音色不可编辑，未传字段保留原值避免覆盖。
    private Mono<VoiceProfile> updateContent(
            VoiceProfile existing, NormalizedUpdate content) {
        if (CreationValues.VOICE_STATUS_DISABLED.equals(existing.status())) {
            return Mono.error(new ApiException(
                    HttpStatus.CONFLICT, "voice-disabled", "已停用的音色不能编辑。"));
        }
        if (CreationValues.VOICE_STATUS_ARCHIVED.equals(existing.status())) {
            return Mono.error(new ApiException(
                    HttpStatus.CONFLICT, "voice-archived", "已归档的音色不能编辑。"));
        }
        var updated = new VoiceProfile(
                existing.id(),
                existing.ownerId(),
                existing.workspaceId(),
                content.name(),
                existing.kind(),
                existing.provider(),
                existing.providerModelId(),
                existing.providerVoiceId(),
                existing.status(),
                existing.visibility(),
                existing.sourceAssetId(),
                content.consentReference() == null
                        ? existing.consentReference()
                        : content.consentReference(),
                content.designPrompt() == null
                        ? existing.designPrompt()
                        : content.designPrompt(),
                content.metadata() == null ? existing.metadata() : content.metadata(),
                existing.createdAt(),
                now(),
                existing.verifiedAt());
        return voices
                .updateContent(updated)
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.CONFLICT,
                        "voice-disabled",
                        "音色状态已变更，无法编辑。")));
    }

    // 仅测试用，替换时间源以稳定时间断言。
    void setClock(Clock clock) {
        this.clock = clock;
    }

    // 克隆必须带样本，设计音色必须带描述，其余类型不允许用户创建。
    private Mono<NormalizedVoice> validateCreateRequest(VoiceProfileCreateRequest request) {
        if (request == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-body-required", "音色内容不能为空。"));
        }
        var name = normalizeName(request.name());
        if (name == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-name-required", "音色名称不能为空。"));
        }
        if (name.length() > NAME_MAX_LENGTH) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-name-too-long", "音色名称不能超过 255 个字符。"));
        }
        var kind = StringUtils.hasText(request.kind()) ? request.kind().trim() : null;
        if (kind == null || !USER_KINDS.contains(kind)) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-kind-invalid", "用户只能创建克隆或设计音色。"));
        }
        var consentReference = normalizeOptional(
                request.consentReference(), CONSENT_REFERENCE_MAX_LENGTH, "voice-consent-too-long",
                "授权引用不能超过 255 个字符。");
        var designPrompt = normalizeOptional(
                request.designPrompt(), DESIGN_PROMPT_MAX_LENGTH, "voice-design-prompt-too-long",
                "音色设计描述不能超过 2000 个字符。");
        if (CreationValues.VOICE_KIND_CLONED.equals(kind)) {
            if (request.sourceAssetId() == null) {
                return Mono.error(new ApiException(
                        HttpStatus.BAD_REQUEST, "voice-sample-required", "克隆音色必须提供音频样本。"));
            }
        }
        if (CreationValues.VOICE_KIND_DESIGNED.equals(kind) && designPrompt == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-design-prompt-required", "设计音色必须提供音色描述。"));
        }
        return Mono.just(new NormalizedVoice(
                name,
                kind,
                request.sourceAssetId(),
                consentReference,
                designPrompt,
                metadata(request.metadata())));
    }

    // 克隆样本必须是本人空间内的音频资产，防止引用他人文件。
    private Mono<Void> validateUserVoiceSource(
            RequestIdentity identity, NormalizedVoice content) {
        if (!CreationValues.VOICE_KIND_CLONED.equals(content.kind())) {
            return Mono.empty();
        }
        return assets
                .require(identity, content.sourceAssetId())
                .flatMap(asset -> "audio".equals(asset.kind())
                        ? Mono.just(asset)
                        : Mono.error(new ApiException(
                                HttpStatus.BAD_REQUEST,
                                "voice-sample-invalid",
                                "音色样本必须是当前工作区的音频资产。")))
                .then();
    }

    // 供应商未配置时直接拒绝，避免写入无法合成的音色。
    private Mono<Void> validateProvider() {
        return Mono.defer(() -> {
            if (!CreationValues.VOICE_PROVIDER_QWEN.equals(provider.provider())
                    || !provider.configured()) {
                return Mono.error(new ApiException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "voice-provider-not-configured",
                        "音色服务尚未配置，暂时无法克隆或设计音色。"));
            }
            return Mono.empty();
        });
    }

    // 厂商返回标识不完整视为失败，避免落库半成品。
    private Mono<VoiceProfile> insertCreated(
            RequestIdentity identity,
            NormalizedVoice content,
            VoiceProviderGateway.CreatedVoice created) {
        if (created == null
                || !StringUtils.hasText(created.providerModelId())
                || !StringUtils.hasText(created.providerVoiceId())) {
            return Mono.error(new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "voice-provider-invalid-response",
                    "音色服务未返回完整的音色标识。"));
        }
        var now = now();
        return voices.insert(new VoiceProfile(
                UUID.randomUUID(),
                identity.ownerId(),
                identity.workspaceId(),
                content.name(),
                content.kind(),
                CreationValues.VOICE_PROVIDER_QWEN,
                created.providerModelId().trim(),
                created.providerVoiceId().trim(),
                CreationValues.VOICE_STATUS_ACTIVE,
                CreationValues.VISIBILITY_PRIVATE,
                content.sourceAssetId(),
                content.consentReference(),
                content.designPrompt(),
                content.metadata(),
                now,
                now,
                now));
    }

    // 更新只允许改名称、授权、描述与元数据，类型和来源保持原值。
    private Mono<NormalizedUpdate> validateUpdateRequest(VoiceProfileUpdateRequest request) {
        if (request == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-body-required", "音色内容不能为空。"));
        }
        var name = normalizeName(request.name());
        if (name == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-name-required", "音色名称不能为空。"));
        }
        if (name.length() > NAME_MAX_LENGTH) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-name-too-long", "音色名称不能超过 255 个字符。"));
        }
        return Mono.just(new NormalizedUpdate(
                name,
                normalizeOptional(
                        request.consentReference(),
                        CONSENT_REFERENCE_MAX_LENGTH,
                        "voice-consent-too-long",
                        "授权引用不能超过 255 个字符。"),
                normalizeOptional(
                        request.designPrompt(),
                        DESIGN_PROMPT_MAX_LENGTH,
                        "voice-design-prompt-too-long",
                        "音色设计描述不能超过 2000 个字符。"),
                request.metadata() == null ? null : metadata(request.metadata())));
    }

    // 系统音色归属固定，必须携带厂商标识，默认公开可见。
    private Mono<NormalizedSystemVoice> validateSystemRequest(
            VoiceProfileSystemCreateRequest request) {
        if (request == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-body-required", "音色内容不能为空。"));
        }
        var name = normalizeName(request.name());
        if (name == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-name-required", "音色名称不能为空。"));
        }
        if (name.length() > NAME_MAX_LENGTH) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-name-too-long", "音色名称不能超过 255 个字符。"));
        }
        if (!StringUtils.hasText(request.providerModelId())
                || !StringUtils.hasText(request.providerVoiceId())) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "voice-provider-id-required",
                    "系统音色必须提供厂商模型和音色标识。"));
        }
        var visibility = StringUtils.hasText(request.visibility())
                ? request.visibility().trim()
                : CreationValues.VISIBILITY_PUBLIC;
        if (!VISIBILITIES.contains(visibility)) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "voice-visibility-invalid", "音色可见范围无效。"));
        }
        var consentReference = normalizeOptional(
                request.consentReference(), CONSENT_REFERENCE_MAX_LENGTH, "voice-consent-too-long",
                "授权引用不能超过 255 个字符。");
        return Mono.just(new NormalizedSystemVoice(
                name,
                request.providerModelId().trim(),
                request.providerVoiceId().trim(),
                consentReference,
                metadata(request.metadata()),
                visibility));
    }

    // 后台按 ID 读取不校验归属，供管理端使用。
    private Mono<VoiceProfile> require(UUID voiceId) {
        return voices.findById(voiceId).switchIfEmpty(Mono.error(voiceNotFound()));
    }

    // 前台读写都要求同空间归属，越权按不存在处理。
    private Mono<VoiceProfile> requireOwned(RequestIdentity identity, UUID voiceId) {
        return voices
                .findById(voiceId)
                .filter(voice -> ContentVisibility.owns(
                        voice.ownerId(), voice.workspaceId(), identity))
                .switchIfEmpty(Mono.error(voiceNotFound()));
    }

    // 多取一条判断是否还有下一页，游标基于更新时间。
    private VoiceProfilePage page(
            List<VoiceProfile> fetched, int limit, String emptyState) {
        var hasMore = fetched.size() > limit;
        var items = hasMore ? fetched.subList(0, limit) : fetched;
        var nextCursor = hasMore && !items.isEmpty()
                ? CreationCursor.encode(items.getLast().updatedAt(), items.getLast().id())
                : null;
        return new VoiceProfilePage(
                List.copyOf(items),
                nextCursor,
                limit,
                items.isEmpty() ? emptyState : null,
                now());
    }

    // 公开可见要求同时满足启用与公开两个条件。
    private static boolean isPublicActive(VoiceProfile voice) {
        return CreationValues.VOICE_STATUS_ACTIVE.equals(voice.status())
                && CreationValues.VISIBILITY_PUBLIC.equals(voice.visibility());
    }

    // 公开视图抹除归属，只保留展示所需元数据。
    private static VoiceProfile publicView(VoiceProfile voice) {
        return new VoiceProfile(
                voice.id(),
                null,
                null,
                voice.name(),
                voice.kind(),
                voice.provider(),
                voice.providerModelId(),
                null,
                voice.status(),
                voice.visibility(),
                null,
                null,
                null,
                publicMetadata(voice.metadata()),
                voice.createdAt(),
                voice.updatedAt(),
                voice.verifiedAt());
    }

    // 公开元数据只保留展示字段，内部字段不对外暴露。
    private static Map<String, Object> publicMetadata(Map<String, Object> metadata) {
        if (metadata == null || metadata.isEmpty()) {
            return Map.of();
        }
        var visible = new LinkedHashMap<String, Object>();
        for (var entry : metadata.entrySet()) {
            if (PUBLIC_METADATA_KEYS.contains(entry.getKey()) && entry.getValue() != null) {
                visible.put(entry.getKey(), entry.getValue());
            }
        }
        return Map.copyOf(visible);
    }

    // 名称去空白，空串按未填处理。
    private static String normalizeName(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }

    // 可空字段统一去空白并按上限校验，超长直接拒绝。
    private static String normalizeOptional(
            String value, int maxLength, String tooLongCode, String tooLongMessage) {
        if (!StringUtils.hasText(value)) {
            return null;
        }
        var normalized = value.trim();
        if (normalized.length() > maxLength) {
            throw new ApiException(HttpStatus.BAD_REQUEST, tooLongCode, tooLongMessage);
        }
        return normalized;
    }

    // 元数据复制为不可变视图，防止调用方后续修改影响已存对象。
    private static Map<String, Object> metadata(Map<String, Object> value) {
        return value == null
                ? Map.of()
                : Collections.unmodifiableMap(new LinkedHashMap<>(value));
    }

    // 音色缺失统一 404，不区分越权与不存在。
    private static ApiException voiceNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "voice-not-found", "音色不存在。");
    }

    // 同名冲突统一 409，由唯一索引兜底并发写入。
    private static ApiException nameConflict() {
        return new ApiException(
                HttpStatus.CONFLICT, "voice-name-conflict", "同名音色已存在。");
    }

    // 统一读取时钟快照，保证同一请求内时间一致。
    private Instant now() {
        return clock.instant();
    }

    private record NormalizedVoice(
            String name,
            String kind,
            UUID sourceAssetId,
            String consentReference,
            String designPrompt,
            Map<String, Object> metadata) {}

    private record NormalizedUpdate(
            String name,
            String consentReference,
            String designPrompt,
            Map<String, Object> metadata) {}

    private record NormalizedSystemVoice(
            String name,
            String providerModelId,
            String providerVoiceId,
            String consentReference,
            Map<String, Object> metadata,
            String visibility) {}
}
