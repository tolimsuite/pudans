package cn.tolim.pudans.core.creation.provider;

import cn.tolim.pudans.contract.creation.GenerationTask;
import cn.tolim.pudans.core.ai.AiSupport;
import cn.tolim.pudans.core.ai.gateway.AiChannelSecrets;
import cn.tolim.pudans.core.ai.provider.AiProviderHttp;
import cn.tolim.pudans.core.ai.provider.dashscope.DashScopeProvider;
import cn.tolim.pudans.core.storage.StorageTransfer;
import cn.tolim.pudans.core.storage.driver.StorageSourceOptions;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelEntity;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelRepository;
import cn.tolim.pudans.infra.r2dbc.creation.AssetRepository;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.math.BigDecimal;
import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.core.io.buffer.DataBufferLimitException;
import org.springframework.core.io.buffer.DefaultDataBufferFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class DashScopeMediaGenerationGateway implements MediaGenerationGateway {

    private static final String PROVIDER = "dashscope";

    private static final String API_KEY = "apiKey";

    private static final Duration RESULT_DOWNLOAD_TIMEOUT = Duration.ofMinutes(30);

    private static final Duration INPUT_SOURCE_TTL = Duration.ofMinutes(30);

    private static final int MAX_IMAGE_QUANTITY = 6;

    private static final int MAX_IMAGE_EDIT_IMAGES = 3;

    private static final int MAX_IMAGE_EDIT_BYTES = 10 * 1024 * 1024;

    private static final int MAX_INPUT_BYTES = 100 * 1024 * 1024;

    private static final int MAX_REFERENCE_ASSETS = 10;

    private static final Set<String> VIDEO_RESOLUTIONS = Set.of("480P", "720P", "1080P");

    private static final Set<String> VIDEO_RATIOS =
            Set.of("adaptive", "21:9", "16:9", "9:16", "1:1", "4:3", "3:4");

    private static final Set<String> IMAGE_2_0_MODELS = Set.of(
            "qwen-image-2.0-pro",
            "qwen-image-2.0-pro-2026-06-22",
            "qwen-image-2.0-pro-2026-04-22",
            "qwen-image-2.0-pro-2026-03-03",
            "qwen-image-2.0",
            "qwen-image-2.0-2026-03-03");

    private static final int IMAGE_MIN_DIMENSION = 512;

    private static final int IMAGE_MAX_DIMENSION = 2048;

    private static final String IMAGE_2_0_DEFAULT_SIZE = "2048*2048";

    private static final String VIDEO_DEFAULT_RESOLUTION = "1080P";

    private static final int VIDEO_MIN_DURATION = 2;

    private static final int VIDEO_MAX_DURATION = 30;

    private static final int VIDEO_DEFAULT_DURATION = 5;

    private static final int VIDEO_SMART_DURATION = -1;

    private static final Set<String> IMAGE_INPUT_TYPES = Set.of(
            "image/jpeg", "image/png", "image/bmp", "image/tiff", "image/webp", "image/gif");

    private static final Set<GenerationTask.Operation> VIDEO_OPERATIONS = Set.of(
            GenerationTask.Operation.TEXT,
            GenerationTask.Operation.REFERENCE,
            GenerationTask.Operation.FRAME);

    private static final String WAV = "audio/wav";

    private final DashScopeMediaClient client;

    private final AiChannelRepository channels;

    private final AiChannelSecrets secrets;

    private final AssetRepository assets;

    private final StorageTransfer storageTransfer;

    private final AiProviderHttp http;

    @Override
    public String provider() {
        return PROVIDER;
    }

    // 按媒体类型分流，空请求在进入供应商前直接失败。
    @Override
    public Mono<Submission> submit(Request request) {
        return Mono.defer(() -> {
            if (request == null) {
                return Mono.error(localFailure(
                        "generation-request-required", "生成请求不能为空。"));
            }
            return switch (request.mediaType()) {
                case IMAGE -> submitImage(request);
                case VIDEO -> submitVideo(request);
                case AUDIO -> submitSpeech(request);
            };
        });
    }

    // 只有视频任务可恢复查询，其他类型缺少供应商任务标识时返回 UNKNOWN。
    @Override
    public Mono<State> find(Reference reference) {
        return Mono.defer(() -> {
            if (reference == null
                    || reference.mediaType() != GenerationTask.MediaType.VIDEO
                    || !StringUtils.hasText(reference.providerTaskId())) {
                return Mono.just(new State(
                        Phase.UNKNOWN,
                        reference == null ? null : reference.providerTaskId(),
                        reference == null ? null : reference.providerRequestId(),
                        "generation-provider-task-unknown",
                        "该生成结果无法从供应商恢复查询。",
                        null));
            }
            return resolve(reference.channelId())
                    .flatMap(channel -> client.videoTask(new DashScopeMediaClient.VideoReference(
                                    DashScopeProvider.mediaBaseUrl(channel.channel().getBaseUrl()),
                                    channel.apiKey(),
                                    reference.providerTaskId()))
                            .onErrorMap(error -> providerFailure(error, "generation-provider-query-failed"))
                            .map(task -> videoState(reference, task)));
        });
    }

    // 仅视频任务支持远端取消，其他类型没有可取消的任务时静默返回。
    @Override
    public Mono<Void> cancel(Reference reference) {
        if (reference == null
                || reference.mediaType() != GenerationTask.MediaType.VIDEO
                || !StringUtils.hasText(reference.providerTaskId())) {
            return Mono.empty();
        }
        return resolve(reference.channelId())
                .flatMap(channel -> client.cancelVideo(new DashScopeMediaClient.VideoReference(
                                DashScopeProvider.mediaBaseUrl(channel.channel().getBaseUrl()),
                                channel.apiKey(),
                                reference.providerTaskId()))
                        .onErrorMap(error -> providerFailure(error, "generation-provider-cancel-failed")));
    }

    // 纯文本图像生成拒绝携带素材，尺寸与数量按官方范围校验。
    private Mono<Submission> submitImage(Request request) {
        if (request.operation() == GenerationTask.Operation.EDIT) {
            return submitImageEdit(request);
        }
        if (request.operation() != GenerationTask.Operation.TEXT) {
            return unsupportedOperation(request);
        }
        if (!inputAssetIds(request).isEmpty()) {
            return Mono.error(localFailure(
                    "generation-text-input-unsupported", "纯文本生成不能携带输入素材。"));
        }
        var settings = settings(request);
        var sizeValue = text(settings.get("size"));
        var size = sizeValue == null ? null : normalizeSize(sizeValue);
        if (sizeValue != null && size == null) {
            return Mono.error(localFailure(
                    "generation-image-size-required", "图像尺寸格式无效或超出支持范围。"));
        }
        if (size == null && IMAGE_2_0_MODELS.contains(request.providerModel())) {
            size = IMAGE_2_0_DEFAULT_SIZE;
        }
        var prompt = prompt(request);
        if (prompt == null) {
            return Mono.error(localFailure(
                    "generation-prompt-required", "图像生成提示词不能为空。"));
        }
        var quantity = quantity(settings, MAX_IMAGE_QUANTITY);
        if (quantity == null) {
            return Mono.error(localFailure(
                    "generation-quantity-invalid",
                    "图像生成数量必须在 1 到 " + MAX_IMAGE_QUANTITY + " 之间。"));
        }
        return imageSubmission(request, prompt, size, quantity, List.of());
    }

    // 编辑模式只对白名单模型开放，并校验输入图片与尺寸约束。
    private Mono<Submission> submitImageEdit(Request request) {
        if (!IMAGE_2_0_MODELS.contains(request.providerModel())) {
            return unsupportedOperation(request);
        }
        var prompt = prompt(request);
        if (prompt == null) {
            return Mono.error(localFailure(
                    "generation-prompt-required", "图像编辑提示词不能为空。"));
        }
        var settings = settings(request);
        var sizeValue = text(settings.get("size"));
        var size = sizeValue == null ? null : normalizeSize(sizeValue);
        if (sizeValue != null && size == null) {
            return Mono.error(localFailure(
                    "generation-image-size-required", "图像编辑尺寸格式无效或超出支持范围。"));
        }
        var quantity = quantity(settings, MAX_IMAGE_QUANTITY);
        if (quantity == null) {
            return Mono.error(localFailure(
                    "generation-quantity-invalid",
                    "图像编辑数量必须在 1 到 " + MAX_IMAGE_QUANTITY + " 之间。"));
        }
        return editImageDataUrls(request)
                .flatMap(inputImages -> imageSubmission(
                        request, prompt, size, quantity, inputImages));
    }

    // 提交后立即把同步结果转换为统一状态，避免调用方依赖供应商响应结构。
    private Mono<Submission> imageSubmission(
            Request request,
            String prompt,
            String size,
            int quantity,
            List<String> inputImages) {
        return resolve(request.channelId()).flatMap(channel -> client
                .image(new DashScopeMediaClient.ImageRequest(
                        DashScopeProvider.mediaBaseUrl(channel.channel().getBaseUrl()),
                        channel.apiKey(),
                        request.providerModel(),
                        prompt,
                        size,
                        quantity,
                        inputImages))
                .onErrorMap(error -> providerSubmissionFailure(
                        error, "generation-provider-request-failed"))
                .flatMap(result -> imageState(request, channel, result))
                .map(state -> new Submission(
                        state.providerTaskId(), state.providerRequestId(), channel.channel().getId(), state)));
    }

    // 图像编辑逐张读取输入图片，并保持用户给定顺序。
    private Mono<List<String>> editImageDataUrls(Request request) {
        var ids = inputAssetIds(request);
        if (ids.size() < 1 || ids.size() > MAX_IMAGE_EDIT_IMAGES) {
            return Mono.error(localFailure(
                    "generation-reference-count-invalid",
                    "图像编辑需要 1 到 " + MAX_IMAGE_EDIT_IMAGES + " 张输入图片。"));
        }
        var unique = new LinkedHashSet<UUID>();
        for (var raw : ids) {
            UUID id;
            try {
                id = UUID.fromString(raw == null ? "" : raw.trim());
            } catch (IllegalArgumentException error) {
                return Mono.error(localFailure(
                        "generation-input-asset-invalid", "输入资产标识无效。"));
            }
            if (!unique.add(id)) {
                return Mono.error(localFailure(
                        "generation-reference-count-invalid", "输入图片不能重复。"));
            }
        }
        var identity = new RequestIdentity(request.ownerId(), request.workspaceId());
        return Flux.fromIterable(unique)
                .concatMap(id -> editImageDataUrl(id, identity))
                .collectList();
    }

    // 逐张校验归属、类型与大小，防止把任意 URL 或超限文件送给供应商。
    private Mono<String> editImageDataUrl(UUID id, RequestIdentity identity) {
        return assets
                .findOwned(id, identity)
                .switchIfEmpty(Mono.error(localFailure(
                        "generation-input-asset-not-found", "输入资产不存在。")))
                .flatMap(asset -> {
                    var kind = asset.kind() == null
                            ? ""
                            : asset.kind().trim().toLowerCase(Locale.ROOT);
                    if (!"image".equals(kind)) {
                        return Mono.error(localFailure(
                                "generation-input-asset-invalid", "图像编辑只支持图片输入。"));
                    }
                    if (!StringUtils.hasText(asset.storageFileId())) {
                        return Mono.error(localFailure(
                                "generation-input-asset-invalid", "输入图片缺少存储文件。"));
                    }
                    var contentType = asset.contentType() == null
                            ? ""
                            : asset.contentType().trim().toLowerCase(Locale.ROOT);
                    if (!IMAGE_INPUT_TYPES.contains(contentType)) {
                        return Mono.error(localFailure(
                                "generation-input-asset-invalid", "输入图片格式不受支持。"));
                    }
                    return storageTransfer
                            .readBytes(asset.storageFileId(), MAX_IMAGE_EDIT_BYTES + 1)
                            .onErrorMap(
                                    DataBufferLimitException.class,
                                    error -> localFailure(
                                            "generation-input-asset-invalid",
                                            "输入图片不能超过 10 MB。"))
                            .flatMap(bytes -> bytes.length > MAX_IMAGE_EDIT_BYTES
                                    ? Mono.error(localFailure(
                                            "generation-input-asset-invalid",
                                            "输入图片不能超过 10 MB。"))
                                    : Mono.just(dataUrl(contentType, bytes)));
                });
    }

    // 视频缺省时使用官方默认值，显式非法值直接拒绝。
    private Mono<Submission> submitVideo(Request request) {
        if (!VIDEO_OPERATIONS.contains(request.operation())) {
            return unsupportedOperation(request);
        }
        var settings = settings(request);
        var resolution = videoResolution(settings.get("resolution"));
        if (resolution == null) {
            return Mono.error(localFailure(
                    "generation-resolution-unsupported", "当前模型不支持所选视频分辨率。"));
        }
        var duration = duration(settings.get("duration"));
        if (duration == null) {
            return Mono.error(localFailure(
                    "generation-duration-invalid",
                    "视频时长必须在 " + VIDEO_MIN_DURATION + " 到 " + VIDEO_MAX_DURATION
                            + " 秒之间，或使用智能时长。"));
        }
        var ratioValue = videoRatio(settings.get("ratio"));
        if (ratioValue != null && !ratioValue.supported()) {
            return Mono.error(localFailure(
                    "generation-ratio-unsupported", "当前模型不支持所选视频比例。"));
        }
        var prompt = prompt(request);
        if (prompt == null) {
            return Mono.error(localFailure(
                    "generation-prompt-required", "视频生成提示词不能为空。"));
        }
        var audio = videoAudio(settings.get("audio"));
        return videoMedia(request).flatMap(media -> resolve(request.channelId())
                .flatMap(channel -> client
                        .submitVideo(new DashScopeMediaClient.VideoRequest(
                                DashScopeProvider.mediaBaseUrl(channel.channel().getBaseUrl()),
                                channel.apiKey(),
                                request.providerModel(),
                                prompt,
                                resolution,
                                duration,
                                ratioValue == null ? null : ratioValue.value(),
                                audio,
                                media))
                        .onErrorMap(error -> providerSubmissionFailure(
                                error, "generation-provider-request-failed"))
                        .flatMap(submitted -> {
                            if (submitted == null || !StringUtils.hasText(submitted.taskId())) {
                                return Mono.error(providerFailure(
                                        "generation-provider-submission-invalid",
                                        "供应商没有返回视频任务标识。"));
                            }
                            var state = new State(
                                    Phase.PENDING,
                                    submitted.taskId(),
                                    submitted.requestId(),
                                    null,
                                    null,
                                    null);
                            return Mono.just(new Submission(
                                    submitted.taskId(),
                                    submitted.requestId(),
                                    channel.channel().getId(),
                                    state));
                        })));
    }

    // 视频输入素材按模式映射为万相 media 角色，并严格校验归属。
    private Mono<List<DashScopeMediaClient.Media>> videoMedia(Request request) {
        var ids = inputAssetIds(request);
        return switch (request.operation()) {
            case TEXT -> ids.isEmpty()
                    ? Mono.just(List.of())
                    : Mono.error(localFailure(
                            "generation-text-input-unsupported",
                            "纯文本生成不能携带输入素材。"));
            case FRAME -> {
                if (ids.isEmpty() || ids.size() > 2) {
                    yield Mono.error(localFailure(
                            "generation-frame-inputs-invalid",
                            "首尾帧生成需要提供一到两张输入图片。"));
                }
                yield videoMedia(request, ids, true);
            }
            case REFERENCE -> {
                if (ids.isEmpty() || ids.size() > MAX_REFERENCE_ASSETS) {
                    yield Mono.error(localFailure(
                            "generation-reference-count-invalid",
                            "参考素材数量必须在 1 到 " + MAX_REFERENCE_ASSETS + " 之间。"));
                }
                yield videoMedia(request, ids, false);
            }
            default -> Mono.error(localFailure(
                    "generation-operation-unsupported",
                    "当前模型尚未适配该生成模式：" + request.operation().getCode() + "。"));
        };
    }

    // 按输入顺序串行解析素材，保持首尾帧与参考素材的语义顺序。
    private Mono<List<DashScopeMediaClient.Media>> videoMedia(
            Request request, List<String> ids, boolean frames) {
        var identity = new RequestIdentity(request.ownerId(), request.workspaceId());
        return Flux.range(0, ids.size())
                .concatMap(index -> videoMedia(request, ids.get(index), identity, frames, index))
                .collectList();
    }

    // 不同操作映射不同 media 角色，首帧与尾帧不能互换。
    private Mono<DashScopeMediaClient.Media> videoMedia(
            Request request,
            String assetId,
            RequestIdentity identity,
            boolean frames,
            int index) {
        UUID id;
        try {
            id = UUID.fromString(assetId == null ? "" : assetId.trim());
        } catch (IllegalArgumentException error) {
            return Mono.error(localFailure(
                    "generation-input-asset-invalid", "输入资产标识无效。"));
        }
        return assets
                .findOwned(id, identity)
                .switchIfEmpty(Mono.error(localFailure(
                        "generation-input-asset-not-found", "输入资产不存在。")))
                .flatMap(asset -> {
                    var kind = asset.kind() == null ? "" : asset.kind().trim().toLowerCase(Locale.ROOT);
                    if (frames) {
                        if (!"image".equals(kind)) {
                            return Mono.error(localFailure(
                                    "generation-frame-inputs-invalid",
                                    "首尾帧生成只支持图片输入。"));
                        }
                        var type = index == 0 ? "first_frame" : "last_frame";
                        return imageDataUrl(asset).map(url -> new DashScopeMediaClient.Media(type, url));
                    }
                    return switch (kind) {
                        case "image" -> imageDataUrl(asset)
                                .map(url -> new DashScopeMediaClient.Media("reference_image", url));
                        case "video" -> inputSourceUrl(asset, index)
                                .map(url -> new DashScopeMediaClient.Media("reference_video", url));
                        case "audio" -> inputSourceUrl(asset, index)
                                .map(url -> new DashScopeMediaClient.Media("reference_audio", url));
                        default -> Mono.error(localFailure(
                                "generation-input-asset-invalid", "输入资产类型不受支持。"));
                    };
                });
    }

    // 图片以 data URL 内联，避免供应商回源访问内网存储。
    private Mono<String> imageDataUrl(cn.tolim.pudans.contract.creation.Asset asset) {
        if (!StringUtils.hasText(asset.storageFileId())) {
            return Mono.error(localFailure(
                    "generation-input-asset-invalid", "输入图片缺少存储文件。"));
        }
        return storageTransfer
                .readBytes(asset.storageFileId(), MAX_INPUT_BYTES)
                .map(bytes -> dataUrl(asset.contentType(), bytes));
    }

    // 视频与音频素材需要供应商可访问的短期直链，缺失时明确失败。
    private Mono<String> inputSourceUrl(cn.tolim.pudans.contract.creation.Asset asset, int index) {
        if (!StringUtils.hasText(asset.storageFileId())) {
            return Mono.error(localFailure(
                    "generation-input-asset-url-unavailable", "输入素材缺少可访问的存储地址。"));
        }
        var displayName = StringUtils.hasText(asset.name())
                ? asset.name()
                : "input-" + (index + 1);
        return storageTransfer
                .sourceUrl(
                        asset.storageFileId(),
                        new StorageSourceOptions(true, displayName, INPUT_SOURCE_TTL))
                .filter(source -> source != null && source.url() != null)
                .map(source -> source.url().toString())
                .switchIfEmpty(Mono.error(localFailure(
                        "generation-input-asset-url-unavailable",
                        "输入素材无法生成供应商可访问的地址。")));
    }

    // 语音仅支持非流式 wav，流式参数直接拒绝以免返回不完整音频。
    private Mono<Submission> submitSpeech(Request request) {
        if (request.operation() != GenerationTask.Operation.SPEECH) {
            return unsupportedOperation(request);
        }
        var settings = settings(request);
        if (Boolean.TRUE.equals(settings.get("stream"))
                || Boolean.TRUE.equals(settings.get("streaming"))) {
            return Mono.error(localFailure(
                    "generation-provider-speech-stream-unsupported",
                    "当前语音生成不支持流式输出。"));
        }
        var prompt = prompt(request);
        if (prompt == null) {
            return Mono.error(localFailure(
                    "generation-speech-text-required", "语音生成文本不能为空。"));
        }
        var voice = text(request.providerVoice());
        if (voice == null) {
            return Mono.error(localFailure(
                    "generation-voice-required", "语音生成需要明确的供应商音色标识。"));
        }
        var format = audioFormat(settings.get("format"));
        if (format == null) {
            return Mono.error(localFailure(
                    "generation-audio-format-unsupported", "当前语音生成仅支持 wav 非流式输出。"));
        }
        var rate = settings.get("rate") instanceof Number number ? number.doubleValue() : null;
        var volume = settings.get("volume") instanceof Number number ? number.intValue() : null;
        var language = text(settings.get("language"));
        var instruction = text(settings.get("instruction"));
        return resolve(request.channelId()).flatMap(channel -> client
                .speech(new DashScopeMediaClient.SpeechRequest(
                        DashScopeProvider.mediaBaseUrl(channel.channel().getBaseUrl()),
                        channel.apiKey(),
                        request.providerModel(),
                        prompt,
                        voice,
                        format,
                        rate,
                        volume,
                        language,
                        instruction))
                .onErrorMap(error -> providerSubmissionFailure(
                        error, "generation-provider-request-failed"))
                .flatMap(result -> speechState(request, channel, result))
                .map(state -> new Submission(
                        state.providerTaskId(), state.providerRequestId(), channel.channel().getId(), state)));
    }

    // 同步图像结果可能同时含 base64 与 URL，按内容优先级落成资产。
    private Mono<State> imageState(
            Request request, ResolvedChannel channel, DashScopeMediaClient.ImageResult result) {
        var images = result == null ? List.<DashScopeMediaClient.ImageContent>of() : result.images();
        if (images == null || images.isEmpty()) {
            return Mono.error(providerFailure(
                    "generation-provider-result-missing", "供应商没有返回图片结果。"));
        }
        var requestId = result.requestId() == null || !StringUtils.hasText(result.requestId())
                ? request.clientReference()
                : result.requestId();
        var values = new ArrayList<Asset>();
        for (var index = 0; index < images.size(); index++) {
            var image = images.get(index);
            if (image == null) {
                continue;
            }
            var assetId = requestId + "-" + index;
            if (StringUtils.hasText(image.base64())) {
                byte[] bytes;
                try {
                    bytes = decodeBase64(image.base64());
                } catch (IllegalArgumentException error) {
                    return Mono.error(providerFailure(
                            "generation-provider-result-invalid",
                            "供应商返回的图片内容无法解码。"));
                }
                var contentType = dataUrlContentType(image.base64());
                values.add(new Asset(
                        assetId,
                        "image-" + (index + 1) + "." + extension(contentType, "png"),
                        contentType,
                        bytes.length,
                        buffer(bytes)));
            } else if (StringUtils.hasText(image.url())) {
                var contentType = imageContentType(image.url());
                values.add(new Asset(
                        assetId,
                        "image-" + (index + 1) + "." + extension(contentType, "png"),
                        contentType,
                        0,
                        http.getBinaryStream(URI.create(image.url()), RESULT_DOWNLOAD_TIMEOUT)));
            }
        }
        if (values.isEmpty()) {
            return Mono.error(providerFailure(
                    "generation-provider-result-invalid", "供应商返回的图片结果缺少地址或内容。"));
        }
        return Mono.just(new State(
                Phase.SUCCEEDED, requestId, requestId, null, null, new Result(values)));
    }

    // 语音结果优先使用 URL，其次 base64，二者都缺失时按供应商失败处理。
    private Mono<State> speechState(
            Request request, ResolvedChannel channel, DashScopeMediaClient.SpeechResult result) {
        if (result == null) {
            return Mono.error(providerFailure(
                    "generation-provider-result-missing", "供应商没有返回语音结果。"));
        }
        var requestId = StringUtils.hasText(result.requestId())
                ? result.requestId()
                : request.clientReference();
        if (StringUtils.hasText(result.url())) {
            var contentType = audioContentType(result.url());
            var asset = new Asset(
                    requestId + "-audio",
                    "speech-" + requestId + "." + extension(contentType, "wav"),
                    contentType,
                    0,
                    http.getBinaryStream(URI.create(result.url()), RESULT_DOWNLOAD_TIMEOUT));
            return Mono.just(new State(
                    Phase.SUCCEEDED,
                    requestId,
                    requestId,
                    null,
                    null,
                    new Result(List.of(asset))));
        }
        if (StringUtils.hasText(result.base64())) {
            byte[] bytes;
            try {
                bytes = decodeBase64(result.base64());
            } catch (IllegalArgumentException error) {
                return Mono.error(providerFailure(
                        "generation-provider-result-invalid", "供应商返回的语音内容无法解码。"));
            }
            var asset = new Asset(
                    requestId + "-audio",
                    "speech-" + requestId + ".wav",
                    WAV,
                    bytes.length,
                    buffer(bytes));
            return Mono.just(new State(
                    Phase.SUCCEEDED,
                    requestId,
                    requestId,
                    null,
                    null,
                    new Result(List.of(asset))));
        }
        return Mono.error(providerFailure(
                "generation-provider-result-missing", "供应商没有返回语音地址或内容。"));
    }

    // 供应商状态字符串并不统一，集中映射为内部阶段并保留原始错误。
    private State videoState(Reference reference, DashScopeMediaClient.VideoTask task) {
        if (task == null) {
            return unknown(reference, "供应商没有返回视频任务状态。");
        }
        var taskId = StringUtils.hasText(task.taskId())
                ? task.taskId()
                : reference.providerTaskId();
        var status = task.status() == null ? "" : task.status().trim().toLowerCase(Locale.ROOT);
        return switch (status) {
            case "pending", "queued", "queueing", "submitted" -> new State(
                    Phase.PENDING, taskId, reference.providerRequestId(), null, null, null);
            case "running", "processing", "in_progress" -> new State(
                    Phase.RUNNING, taskId, reference.providerRequestId(), null, null, null);
            case "succeeded", "success", "completed", "complete" -> videoResult(
                    reference, taskId, task);
            case "failed", "fail", "error" -> new State(
                    Phase.FAILED,
                    taskId,
                    reference.providerRequestId(),
                    StringUtils.hasText(task.code()) ? task.code() : "generation-provider-failed",
                    StringUtils.hasText(task.message()) ? task.message() : "供应商任务执行失败。",
                    null);
            case "cancelled", "canceled", "cancel" -> new State(
                    Phase.CANCELLED, taskId, reference.providerRequestId(), null, null, null);
            default -> unknown(reference, "无法确认供应商任务状态。");
        };
    }

    // 成功状态缺少视频地址仍按失败处理，避免生成空资产。
    private State videoResult(
            Reference reference, String taskId, DashScopeMediaClient.VideoTask task) {
        if (!StringUtils.hasText(task.videoUrl())) {
            return new State(
                    Phase.FAILED,
                    taskId,
                    reference.providerRequestId(),
                    "generation-provider-result-missing",
                    "供应商没有返回视频地址。",
                    null);
        }
        var asset = new Asset(
                taskId + "-video",
                "video.mp4",
                "video/mp4",
                0,
                http.getBinaryStream(URI.create(task.videoUrl()), RESULT_DOWNLOAD_TIMEOUT));
        return new State(
                Phase.SUCCEEDED,
                taskId,
                reference.providerRequestId(),
                null,
                null,
                new Result(List.of(asset)));
    }

    // 无法识别的状态一律返回 UNKNOWN，交由上层重试而不是伪造成功。
    private static State unknown(Reference reference, String message) {
        return new State(
                Phase.UNKNOWN,
                reference.providerTaskId(),
                reference.providerRequestId(),
                "generation-provider-task-unknown",
                message,
                null);
    }

    // 每次调用重新校验渠道归属、启用状态与密钥，防止使用失活渠道。
    private Mono<ResolvedChannel> resolve(UUID channelId) {
        if (channelId == null) {
            return Mono.error(localFailure(
                    "generation-provider-channel-missing", "生成任务缺少供应商渠道。"));
        }
        return channels
                .findById(channelId)
                .switchIfEmpty(Mono.error(localFailure(
                        "generation-provider-channel-not-found", "生成渠道不存在。")))
                .flatMap(channel -> {
                    if (!PROVIDER.equals(channel.getProvider())
                            || !AiSupport.ACTIVE.equals(channel.getStatus())) {
                        return Mono.error(localFailure(
                                "generation-provider-channel-unavailable", "生成渠道不可用。"));
                    }
                    return secrets
                            .resolve(channel)
                            .onErrorMap(error -> new Failure(
                                    "generation-provider-credentials-unavailable",
                                    "无法读取生成渠道凭据。",
                                    false,
                                    error))
                            .flatMap(credentials -> {
                                var apiKey = credentials == null ? null : credentials.get(API_KEY);
                                if (!StringUtils.hasText(apiKey)) {
                                    return Mono.error(localFailure(
                                            "generation-provider-credentials-missing",
                                            "生成渠道缺少 API Key。"));
                                }
                                return Mono.just(new ResolvedChannel(channel, apiKey.trim()));
                            });
                });
    }

    // 未适配的操作在本地失败，不把请求发送给供应商。
    private static Mono<Submission> unsupportedOperation(Request request) {
        return Mono.error(localFailure(
                "generation-operation-unsupported",
                "当前模型尚未适配该生成模式：" + request.operation().getCode() + "。"));
    }

    private static Map<String, Object> settings(Request request) {
        return request.settings() == null ? Map.of() : request.settings();
    }

    private static String prompt(Request request) {
        return text(request.prompt());
    }

    private static List<String> inputAssetIds(Request request) {
        return request.inputAssetIds() == null ? List.of() : request.inputAssetIds();
    }

    // 没有内容类型时按 PNG 兜底，保证 data URL 可被供应商解析。
    private static String dataUrl(String contentType, byte[] bytes) {
        var type = StringUtils.hasText(contentType) ? contentType : "image/png";
        return "data:" + type + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }

    // 兼容 x/X/× 分隔并按官方范围校验宽高，统一输出星号格式。
    private static String normalizeSize(String size) {
        var value = size.trim().replace('x', '*').replace('X', '*').replace('×', '*');
        var separator = value.indexOf('*');
        if (separator <= 0
                || separator != value.lastIndexOf('*')
                || separator == value.length() - 1) {
            return null;
        }
        try {
            var width = Integer.parseInt(value.substring(0, separator).trim());
            var height = Integer.parseInt(value.substring(separator + 1).trim());
            var supported = width >= IMAGE_MIN_DIMENSION
                    && width <= IMAGE_MAX_DIMENSION
                    && height >= IMAGE_MIN_DIMENSION
                    && height <= IMAGE_MAX_DIMENSION;
            return supported ? width + "*" + height : null;
        } catch (NumberFormatException error) {
            return null;
        }
    }

    // 数量缺省为 1，超出模型上限直接判定参数无效。
    private static Integer quantity(Map<String, Object> settings, int max) {
        var value = settings.get("quantity");
        if (value == null) {
            value = settings.get("n");
        }
        if (value == null) {
            return 1;
        }
        if (!(value instanceof Number number) || !isIntegral(number)) {
            return null;
        }
        var quantity = number.longValue();
        return quantity >= 1 && quantity <= max ? (int) quantity : null;
    }

    // 分辨率缺省为官方默认档，显式值必须命中白名单。
    private static String videoResolution(Object value) {
        var resolution = text(value);
        if (resolution == null) {
            return VIDEO_DEFAULT_RESOLUTION;
        }
        var normalized = resolution.trim().toUpperCase(Locale.ROOT);
        return VIDEO_RESOLUTIONS.contains(normalized) ? normalized : null;
    }

    // 时长接受 2 到 30 秒，-1 表示智能时长。
    private static Integer duration(Object value) {
        if (value == null) {
            return VIDEO_DEFAULT_DURATION;
        }
        if (!(value instanceof Number number) || !isIntegral(number)) {
            return null;
        }
        var seconds = number.longValue();
        if (seconds == VIDEO_SMART_DURATION) {
            return (int) seconds;
        }
        return seconds >= VIDEO_MIN_DURATION && seconds <= VIDEO_MAX_DURATION
                ? (int) seconds
                : null;
    }

    // 音频开关缺省为开启，非布尔值不能静默忽略。
    private static boolean videoAudio(Object value) {
        if (value == null) {
            return true;
        }
        if (value instanceof Boolean enabled) {
            return enabled;
        }
        throw localFailure("generation-audio-invalid", "音频开关必须是布尔值。");
    }

    // 整数值用 BigDecimal 判断，避免 2.5 被截断成 2 秒。
    private static boolean isIntegral(Number number) {
        return new BigDecimal(number.toString()).stripTrailingZeros().scale() <= 0;
    }

    // 自动比例映射为 adaptive，未知比例保留但标记不支持。
    private static Ratio videoRatio(Object value) {
        var ratio = text(value);
        if (ratio == null) {
            return null;
        }
        var normalized = ratio.trim();
        if ("auto".equalsIgnoreCase(normalized) || "自动".equals(normalized)) {
            return new Ratio("adaptive", true);
        }
        if (VIDEO_RATIOS.contains(normalized)) {
            return new Ratio(normalized, true);
        }
        return new Ratio(normalized, false);
    }

    // 语音输出只接受 wav，其他格式会导致结果无法解码。
    private static String audioFormat(Object value) {
        var format = text(value);
        if (format == null) {
            return "wav";
        }
        return "wav".equalsIgnoreCase(format.trim()) ? "wav" : null;
    }

    // 按 URL 扩展名推断图片类型，未知扩展名按 PNG 处理。
    private static String imageContentType(String url) {
        var path = URI.create(url).getPath();
        if (path == null) {
            return "image/png";
        }
        var normalized = path.toLowerCase(Locale.ROOT);
        if (normalized.endsWith(".jpg") || normalized.endsWith(".jpeg")) {
            return "image/jpeg";
        }
        if (normalized.endsWith(".webp")) {
            return "image/webp";
        }
        return "image/png";
    }

    // 仅 mp3 与 wav 可识别，其余按 wav 处理以匹配提交格式。
    private static String audioContentType(String url) {
        var path = URI.create(url).getPath();
        if (path == null) {
            return WAV;
        }
        return path.toLowerCase(Locale.ROOT).endsWith(".mp3") ? "audio/mpeg" : WAV;
    }

    // 从 data URL 头提取媒体类型，格式不完整时回退 PNG。
    private static String dataUrlContentType(String value) {
        if (value == null || !value.startsWith("data:")) {
            return "image/png";
        }
        var separator = value.indexOf(';');
        var colon = value.indexOf(':');
        if (separator < 0 || colon < 0 || separator <= colon + 1) {
            return "image/png";
        }
        return value.substring(colon + 1, separator);
    }

    // 兼容带前缀的 data URL，解码失败由调用方转换为供应商结果错误。
    private static byte[] decodeBase64(String value) {
        var text = value;
        var comma = text.indexOf(',');
        if (text.startsWith("data:") && comma >= 0) {
            text = text.substring(comma + 1);
        }
        return Base64.getDecoder().decode(text);
    }

    // 扩展名只由受控内容类型映射，避免把供应商 URL 的路径带进文件名。
    private static String extension(String contentType, String fallback) {
        return switch (contentType) {
            case "image/jpeg" -> "jpg";
            case "image/webp" -> "webp";
            case "audio/mpeg" -> "mp3";
            case "audio/pcm" -> "pcm";
            case "audio/wav" -> "wav";
            default -> fallback;
        };
    }

    private static String text(Object value) {
        return value == null || !StringUtils.hasText(value.toString())
                ? null
                : value.toString().trim();
    }

    private static Flux<DataBuffer> buffer(byte[] bytes) {
        return Flux.just(DefaultDataBufferFactory.sharedInstance.wrap(bytes));
    }

    // 本地校验失败标记请求未发出，结算时不能按供应商已受理处理。
    private static Failure localFailure(String code, String message) {
        return new Failure(code, message, false);
    }

    // 供应商失败标记请求已发出，调用方需要按未知结果处理。
    private static Failure providerFailure(String code, String message) {
        return new Failure(code, message, true);
    }

    // 保留底层异常并把未知网络错误统一包装为供应商失败。
    private static Throwable providerFailure(Throwable error, String code) {
        if (error instanceof Failure failure) {
            return failure;
        }
        var message = error.getMessage();
        return new Failure(
                code,
                "供应商请求失败：" + (message == null ? error.getClass().getSimpleName() : message),
                true,
                error);
    }

    // 提交阶段限流视为未发送，避免把供应商拒绝误判为远端任务已创建。
    private static Throwable providerSubmissionFailure(Throwable error, String code) {
        if (ProviderRateLimits.isRateLimited(error)) {
            return new Failure(
                    MediaGenerationGateway.RATE_LIMITED_CODE,
                    MediaGenerationGateway.RATE_LIMITED_MESSAGE,
                    false,
                    error);
        }
        return providerFailure(error, code);
    }

    private record ResolvedChannel(AiChannelEntity channel, String apiKey) {}

    private record Ratio(String value, boolean supported) {}
}
