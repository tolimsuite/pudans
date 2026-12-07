package cn.tolim.pudans.core.creation.provider;

import cn.tolim.pudans.contract.creation.Asset;
import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.core.ai.AiSupport;
import cn.tolim.pudans.core.ai.gateway.AiChannelSecrets;
import cn.tolim.pudans.core.ai.provider.AiProviderHttp;
import cn.tolim.pudans.core.ai.provider.dashscope.DashScopeLanguageHints;
import cn.tolim.pudans.core.ai.provider.dashscope.DashScopeProvider;
import cn.tolim.pudans.core.storage.StorageTransfer;
import cn.tolim.pudans.infra.contract.utils.JsonUtils;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelEntity;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelModelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiDefaultModelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiModelRepository;
import cn.tolim.pudans.infra.r2dbc.creation.AssetRepository;
import java.net.URI;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.buffer.DataBufferLimitException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class DashScopeVoiceProviderGateway implements VoiceProviderGateway {

    private static final String CHANNEL_PROVIDER = "dashscope";

    private static final String API_KEY = "apiKey";

    private static final String AUDIO_CAPABILITY = "audio";

    private static final String ENROLLMENT_MODEL = "voice-enrollment";

    private static final String ENROLLMENT_PATH = "/services/audio/tts/customization";

    private static final String ACTION_CREATE = "create_voice";

    private static final String ACTION_QUERY = "query_voice";

    private static final String ACTION_DELETE = "delete_voice";

    private static final String STATUS_DEPLOYING = "DEPLOYING";

    private static final String STATUS_PENDING = "PENDING";

    private static final String STATUS_OK = "OK";

    private static final Duration ENROLLMENT_TIMEOUT = Duration.ofMinutes(2);

    private static final Duration STATUS_RETRY_INTERVAL = Duration.ofSeconds(1);

    private static final int MAX_STATUS_ATTEMPTS = 30;

    private static final int MAX_CLONE_BYTES = 10 * 1024 * 1024;

    private static final int DESIGN_PROMPT_MAX_LENGTH = 500;

    private static final int PREVIEW_TEXT_MIN_LENGTH = 15;

    private static final int PREVIEW_TEXT_MAX_LENGTH = 200;

    private static final int MAX_PROMPT_AUDIO_LENGTH_SECONDS = 30;

    private static final Pattern MODEL_KEY_PATTERN = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]*");

    private final AiChannelRepository channels;

    private final AiChannelSecrets secrets;

    private final AiProviderHttp http;

    private final AssetRepository assets;

    private final StorageTransfer storageTransfer;

    private final AiModelRepository models;

    private final AiChannelModelRepository channelModels;

    private final AiDefaultModelRepository defaults;

    private final DashScopeMediaClient media;

    @Override
    public String provider() {
        return QWEN_PROVIDER;
    }

    @Override
    public boolean configured() {
        return true;
    }

    // 按音色类型组装真实请求，纯校验失败不触达供应商。
    @Override
    public Mono<CreatedVoice> create(VoiceRegistration registration) {
        return Mono.defer(() -> {
            if (registration == null) {
                return Mono.error(localFailure(
                        "voice-registration-required", "音色注册信息不能为空。"));
            }
            var metadata = registration.metadata() == null
                    ? Map.<String, Object>of()
                    : registration.metadata();
            if (CreationValues.VOICE_KIND_DESIGNED.equals(registration.kind())) {
                return createDesigned(registration, metadata);
            }
            if (CreationValues.VOICE_KIND_CLONED.equals(registration.kind())) {
                return createCloned(registration, metadata);
            }
            return Mono.error(localFailure(
                    "voice-kind-invalid", "用户只能创建克隆或设计音色。"));
        });
    }

    @Override
    public Mono<Void> delete(String workspaceId, String providerVoiceId) {
        return Mono.defer(() -> {
            if (!StringUtils.hasText(providerVoiceId)) {
                return Mono.error(localFailure(
                        "voice-provider-id-required", "音色缺少供应商标识，无法删除。"));
            }
            return resolveChannel(workspaceId).flatMap(channel -> {
                var body = new LinkedHashMap<String, Object>();
                body.put("model", ENROLLMENT_MODEL);
                var input = new LinkedHashMap<String, Object>();
                input.put("action", ACTION_DELETE);
                input.put("voice_id", providerVoiceId.trim());
                body.put("input", input);
                return postEnrollment(channel, body).then();
            });
        });
    }

    @Override
    public Mono<PreviewAudio> preview(
            String workspaceId,
            String providerModelId,
            String providerVoiceId,
            String text,
            String language) {
        return Mono.defer(() -> {
            if (!StringUtils.hasText(providerModelId) || !StringUtils.hasText(providerVoiceId)) {
                return Mono.error(localFailure(
                        "voice-provider-id-required", "音色缺少供应商模型或音色标识，无法试听。"));
            }
            if (!StringUtils.hasText(text)) {
                return Mono.error(localFailure(
                        "voice-preview-text-required", "试听文案不能为空。"));
            }
            return resolveChannel(workspaceId)
                    .flatMap(channel -> media.speech(new DashScopeMediaClient.SpeechRequest(
                            DashScopeProvider.mediaBaseUrl(channel.channel().getBaseUrl()),
                            channel.apiKey(),
                            providerModelId.trim(),
                            text.trim(),
                            providerVoiceId.trim(),
                            "wav",
                            1.0,
                            50,
                            DashScopeLanguageHints.normalize(language),
                            null)))
                    .map(result -> {
                        if (StringUtils.hasText(result.url())) {
                            return new PreviewAudio(secureAudioUrl(result.url()));
                        }
                        if (StringUtils.hasText(result.base64())) {
                            return new PreviewAudio("data:audio/wav;base64," + result.base64());
                        }
                        throw new ApiException(
                                HttpStatus.BAD_GATEWAY,
                                "voice-preview-invalid-response",
                                "音色试听服务未返回可播放的音频。");
                    })
                    .onErrorMap(DashScopeVoiceProviderGateway::providerFailure);
        });
    }

    // 云端页面为 HTTPS，供应商 HTTP 音频需升级协议避免混合内容拦截。
    private static String secureAudioUrl(String url) {
        return url.startsWith("http://") ? "https://" + url.substring("http://".length()) : url;
    }

    // 设计音色用文案生成声音，试听文案由供应商直接合成预览。
    private Mono<CreatedVoice> createDesigned(
            VoiceRegistration registration,
            Map<String, Object> metadata) {
        var prompt = text(registration.designPrompt());
        if (prompt == null) {
            return Mono.error(localFailure(
                    "voice-design-prompt-required", "设计音色必须提供音色描述。"));
        }
        if (prompt.length() > DESIGN_PROMPT_MAX_LENGTH) {
            return Mono.error(localFailure(
                    "voice-design-prompt-too-long", "音色设计描述不能超过 500 个字符。"));
        }
        var previewText = text(metadata.get("sampleText"));
        if (previewText == null
                || previewText.length() < PREVIEW_TEXT_MIN_LENGTH
                || previewText.length() > PREVIEW_TEXT_MAX_LENGTH) {
            return Mono.error(localFailure(
                    "voice-preview-text-invalid",
                    "试听文案长度必须在 15 到 200 个字符之间。"));
        }
        var languageHint = DashScopeLanguageHints.normalize(text(metadata.get("language")));
        if (languageHint == null) {
            languageHint = "zh";
        }
        if (!DashScopeLanguageHints.supportsDesign(languageHint)) {
            return Mono.error(localFailure(
                    "voice-design-language-unsupported",
                    "音色设计目前仅支持中文和英文。"));
        }
        var input = new LinkedHashMap<String, Object>();
        input.put("action", ACTION_CREATE);
        input.put("voice_prompt", prompt);
        input.put("preview_text", previewText);
        input.put("language_hints", List.of(languageHint));
        var parameters = new LinkedHashMap<String, Object>();
        parameters.put("sample_rate", 24000);
        parameters.put("response_format", "wav");
        return submit(input, parameters, registration.workspaceId(), metadata);
    }

    // 克隆音色读取本人已上传样本并转为供应商要求的 data URL。
    private Mono<CreatedVoice> createCloned(
            VoiceRegistration registration,
            Map<String, Object> metadata) {
        if (registration.sourceAssetId() == null) {
            return Mono.error(localFailure(
                    "voice-sample-required", "克隆音色必须提供音频样本。"));
        }
        return assets
                .findById(registration.sourceAssetId())
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.NOT_FOUND, "voice-sample-not-found", "音色样本不存在。")))
                .flatMap(asset -> {
                    if (!"audio".equals(asset.kind())
                            || !StringUtils.hasText(asset.storageFileId())) {
                        return Mono.error(localFailure(
                                "voice-sample-invalid", "音色样本必须是可读取的音频文件。"));
                    }
                    var contentType = audioContentType(asset);
                    if (contentType == null) {
                        return Mono.error(localFailure(
                                "voice-sample-type-invalid", "音色样本的文件类型无效。"));
                    }
                    return storageTransfer
                            .readBytes(asset.storageFileId(), MAX_CLONE_BYTES)
                            .onErrorMap(
                                    DataBufferLimitException.class,
                                    error -> localFailure(
                                            "voice-sample-too-large",
                                            "音频样本不能超过 10 MB。"))
                            .flatMap(bytes -> {
                                if (bytes.length == 0) {
                                    return Mono.error(localFailure(
                                            "voice-sample-empty", "音频样本内容不能为空。"));
                                }
                                var input = new LinkedHashMap<String, Object>();
                                input.put("action", ACTION_CREATE);
                                input.put("audio", dataUrl(contentType, bytes));
                                input.put(
                                        "max_prompt_audio_length",
                                        MAX_PROMPT_AUDIO_LENGTH_SECONDS);
                                var languageHint = DashScopeLanguageHints.normalize(
                                        text(metadata.get("language")));
                                if (languageHint != null) {
                                    input.put("language_hints", List.of(languageHint));
                                }
                                return submit(input, Map.of(), registration.workspaceId(), metadata);
                            });
                });
    }

    // 目标模型先按工作区默认值或真实模型标识解析，再调用音色注册接口。
    private Mono<CreatedVoice> submit(
            Map<String, Object> input,
            Map<String, Object> parameters,
            String workspaceId,
            Map<String, Object> metadata) {
        return resolveTargetModel(workspaceId, metadata).flatMap(target -> resolveChannel(workspaceId)
                .flatMap(channel -> {
                    var body = new LinkedHashMap<String, Object>();
                    body.put("model", ENROLLMENT_MODEL);
                    var enrollmentInput = new LinkedHashMap<String, Object>(input);
                    enrollmentInput.put("target_model", target.modelKey());
                    enrollmentInput.put("prefix", prefix());
                    body.put("input", enrollmentInput);
                    if (!parameters.isEmpty()) {
                        body.put("parameters", parameters);
                    }
                    return postEnrollment(channel, body)
                            .map(response -> parseCreatedVoice(response, target.modelKey()))
                            .flatMap(created -> awaitVoiceReady(channel, created));
                }));
    }

    // 每次调用重新筛选当前工作区的启用渠道，渠道失效时返回明确不可用状态。
    private Mono<ResolvedChannel> resolveChannel(String workspaceId) {
        return Mono.defer(() -> {
            var workspace = requireWorkspace(workspaceId);
            return channels
                    .findAllByWorkspace(workspace)
                    .filter(channel -> CHANNEL_PROVIDER.equals(channel.getProvider())
                            && AiSupport.ACTIVE.equals(channel.getStatus()))
                    .next()
                    .switchIfEmpty(Mono.error(new ApiException(
                            HttpStatus.SERVICE_UNAVAILABLE,
                            "voice-provider-not-configured",
                            "当前工作区尚未配置可用的音色服务渠道。")))
                    .flatMap(channel -> secrets
                            .resolve(channel)
                            .onErrorMap(error -> new ApiException(
                                    HttpStatus.SERVICE_UNAVAILABLE,
                                    "voice-provider-credentials-unavailable",
                                    "无法读取音色服务凭据。",
                                    error))
                            .flatMap(credentials -> {
                                var apiKey = credentials == null ? null : credentials.get(API_KEY);
                                if (!StringUtils.hasText(apiKey)) {
                                    return Mono.error(new ApiException(
                                            HttpStatus.SERVICE_UNAVAILABLE,
                                            "voice-provider-credentials-missing",
                                            "音色服务缺少可用的 API Key。"));
                                }
                                return Mono.just(new ResolvedChannel(channel, apiKey.trim()));
                            }));
        });
    }

    // UUID 形式的模型标识取渠道映射的真实上游模型名，普通模型名直接透传。
    private Mono<ResolvedModel> resolveTargetModel(
            String workspaceId, Map<String, Object> metadata) {
        return Mono.defer(() -> {
            var workspace = requireWorkspace(workspaceId);
            var requested = text(metadata.get("providerModelId"));
            if (requested != null) {
                return resolveRequestedModel(requested);
            }
            return defaults
                    .findByWorkspaceAndCapability(workspace, AUDIO_CAPABILITY)
                    .switchIfEmpty(Mono.error(new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "voice-model-unavailable",
                            "当前工作区未配置音频模型，无法创建音色。")))
                    .flatMap(model -> resolveModelId(model.modelId()));
        });
    }

    private Mono<ResolvedModel> resolveRequestedModel(String value) {
        try {
            return resolveModelId(UUID.fromString(value));
        } catch (IllegalArgumentException ignored) {
            if (!MODEL_KEY_PATTERN.matcher(value).matches()) {
                return Mono.error(localFailure(
                        "voice-model-id-invalid", "音色模型标识无效。"));
            }
            return Mono.just(new ResolvedModel(value));
        }
    }

    private Mono<ResolvedModel> resolveModelId(UUID modelId) {
        return models
                .findById(modelId)
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "voice-model-unavailable",
                        "音色模型不存在。")))
                .flatMap(model -> {
                    if (model.capabilities() == null
                            || !model.capabilities().containsKey(AUDIO_CAPABILITY)) {
                        return Mono.error(new ApiException(
                                HttpStatus.BAD_REQUEST,
                                "generation-model-media-type-unsupported",
                                "当前模型不支持音频生成。"));
                    }
                    return channelModels
                            .findEnabledRoute(modelId)
                            .switchIfEmpty(Mono.error(new ApiException(
                                    HttpStatus.SERVICE_UNAVAILABLE,
                                    "voice-model-not-configured",
                                    "音色模型没有可用的渠道路由。")))
                            .flatMap(route -> {
                                var upstream = text(route.upstreamModelKey());
                                return upstream == null
                                        ? Mono.error(new ApiException(
                                                HttpStatus.BAD_GATEWAY,
                                                "voice-provider-invalid-response",
                                                "音色模型缺少真实的上游模型标识。"))
                                        : Mono.just(new ResolvedModel(upstream));
                            });
                });
    }

    // 创建后轮询审核状态，只有审核通过才允许落库。
    private Mono<CreatedVoice> awaitVoiceReady(ResolvedChannel channel, CreatedVoice created) {
        return pollVoiceStatus(channel, created.providerVoiceId(), 1)
                .map(status -> created);
    }

    private Mono<VoiceStatus> pollVoiceStatus(
            ResolvedChannel channel, String voiceId, int attempt) {
        return queryVoiceStatus(channel, voiceId).flatMap(status -> {
            var value = status.status().toUpperCase(Locale.ROOT);
            if (STATUS_OK.equals(value)) {
                return Mono.just(status);
            }
            if (STATUS_DEPLOYING.equals(value) || STATUS_PENDING.equals(value)) {
                if (attempt >= MAX_STATUS_ATTEMPTS) {
                    return Mono.error(new ApiException(
                            HttpStatus.GATEWAY_TIMEOUT,
                            "voice-provider-status-timeout",
                            "音色审核超时，请稍后在音色库中确认。"));
                }
                return Mono.delay(STATUS_RETRY_INTERVAL)
                        .then(pollVoiceStatus(channel, voiceId, attempt + 1));
            }
            return Mono.error(new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "voice-provider-voice-rejected",
                    "音色审核未通过，无法使用。"));
        });
    }

    private Mono<VoiceStatus> queryVoiceStatus(ResolvedChannel channel, String voiceId) {
        var body = new LinkedHashMap<String, Object>();
        body.put("model", ENROLLMENT_MODEL);
        var input = new LinkedHashMap<String, Object>();
        input.put("action", ACTION_QUERY);
        input.put("voice_id", voiceId);
        body.put("input", input);
        return postEnrollment(channel, body).map(DashScopeVoiceProviderGateway::parseVoiceStatus);
    }

    private Mono<String> postEnrollment(ResolvedChannel channel, Map<String, Object> body) {
        var uri = URI.create(
                DashScopeProvider.mediaBaseUrl(channel.channel().getBaseUrl())
                        + ENROLLMENT_PATH);
        return http.postJson(
                        uri,
                        Map.of(API_KEY, channel.apiKey()),
                        Map.of(),
                        body,
                        ENROLLMENT_TIMEOUT)
                .onErrorMap(DashScopeVoiceProviderGateway::providerFailure);
    }

    // 供应商返回缺失 voice_id 时视为失败，避免落库半成品音色。
    private static CreatedVoice parseCreatedVoice(String response, String targetModel) {
        try {
            var root = JsonUtils.mapper().readTree(response);
            var output = root.path("output");
            var voiceId = text(output.path("voice_id").asText(null));
            if (voiceId == null) {
                var message = text(root.path("message").asText(null));
                throw new ApiException(
                        HttpStatus.BAD_GATEWAY,
                        "voice-provider-invalid-response",
                        message == null ? "音色服务未返回完整的音色标识。" : "音色服务请求失败：" + message);
            }
            return new CreatedVoice(targetModel, voiceId);
        } catch (ApiException error) {
            throw error;
        } catch (Exception error) {
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "voice-provider-invalid-response",
                    "音色服务返回了无法解析的数据。",
                    error);
        }
    }

    private static VoiceStatus parseVoiceStatus(String response) {
        try {
            var root = JsonUtils.mapper().readTree(response);
            var status = text(root.path("output").path("status").asText(null));
            if (status == null) {
                throw new ApiException(
                        HttpStatus.BAD_GATEWAY,
                        "voice-provider-invalid-response",
                        "音色服务未返回音色审核状态。");
            }
            return new VoiceStatus(status);
        } catch (ApiException error) {
            throw error;
        } catch (Exception error) {
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "voice-provider-invalid-response",
                    "音色服务返回了无法解析的数据。",
                    error);
        }
    }

    // 供应商异常统一转为网关错误，不把凭据或原始请求写入响应。
    private static Throwable providerFailure(Throwable error) {
        if (error instanceof ApiException api) {
            var reason = api.getReason();
            return new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "voice-provider-request-failed",
                    reason == null ? "音色服务请求失败。" : "音色服务请求失败：" + reason,
                    error);
        }
        return new ApiException(
                HttpStatus.BAD_GATEWAY,
                "voice-provider-request-failed",
                "音色服务请求失败。",
                error);
    }

    // 内容类型缺失时按文件名扩展名回退，仍无法识别则拒绝。
    private static String audioContentType(Asset asset) {
        var contentType = text(asset.contentType());
        if (contentType != null
                && contentType.toLowerCase(Locale.ROOT).startsWith("audio/")) {
            return contentType;
        }
        var name = text(asset.name());
        if (name == null) {
            return null;
        }
        var lower = name.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".mp3")) {
            return "audio/mpeg";
        }
        if (lower.endsWith(".wav")) {
            return "audio/wav";
        }
        if (lower.endsWith(".m4a")) {
            return "audio/mp4";
        }
        return null;
    }

    // 前缀只允许字母数字且最长 9 位，使用随机十六进制避免并发冲突。
    private static String prefix() {
        return "v" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    private static String dataUrl(String contentType, byte[] bytes) {
        return "data:" + contentType + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }

    private static String requireWorkspace(String workspaceId) {
        if (!StringUtils.hasText(workspaceId)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "request-workspace-missing",
                    "缺少当前工作区请求头。");
        }
        return workspaceId.trim();
    }

    private static String text(Object value) {
        return value == null || !StringUtils.hasText(value.toString())
                ? null
                : value.toString().trim();
    }

    private static ApiException localFailure(String code, String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, code, message);
    }

    private record ResolvedChannel(AiChannelEntity channel, String apiKey) {}

    private record ResolvedModel(String modelKey) {}

    private record VoiceStatus(String status) {}
}
