package cn.tolim.pudans.core.creation.provider;

import cn.tolim.pudans.core.ai.provider.dashscope.DashScopeLanguageHints;
import com.alibaba.dashscope.aigc.imagegeneration.ImageGeneration;
import com.alibaba.dashscope.aigc.imagegeneration.ImageGenerationMessage;
import com.alibaba.dashscope.aigc.imagegeneration.ImageGenerationParam;
import com.alibaba.dashscope.aigc.multimodalconversation.MultiModalConversation;
import com.alibaba.dashscope.aigc.multimodalconversation.MultiModalConversationParam;
import com.alibaba.dashscope.aigc.multimodalconversation.MultiModalConversationResult;
import com.alibaba.dashscope.aigc.videosynthesis.VideoSynthesis;
import com.alibaba.dashscope.aigc.videosynthesis.VideoSynthesisParam;
import com.alibaba.dashscope.api.SynchronizeHalfDuplexApi;
import com.alibaba.dashscope.audio.http_tts.HttpSpeechSynthesisParam;
import com.alibaba.dashscope.common.DashScopeResult;
import com.alibaba.dashscope.common.MultiModalMessage;
import com.alibaba.dashscope.common.OutputMode;
import com.alibaba.dashscope.common.Status;
import com.alibaba.dashscope.exception.ApiException;
import com.alibaba.dashscope.protocol.ApiServiceOption;
import com.alibaba.dashscope.protocol.HttpMethod;
import com.alibaba.dashscope.protocol.Protocol;
import com.alibaba.dashscope.protocol.StreamingMode;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import lombok.experimental.SuperBuilder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

@Component
class SdkDashScopeMediaClient implements DashScopeMediaClient {

    private static final String PROTOCOL = Protocol.HTTP.getValue();

    private static final String AUDIO_TASK_GROUP = "audio";

    private static final String SPEECH_SYNTHESIS_TASK = "tts";

    private static final String SPEECH_SYNTHESIZER_FUNCTION = "SpeechSynthesizer";

    private static final int SPEECH_SAMPLE_RATE = 22050;

    @Override
    public Mono<ImageResult> image(ImageRequest request) {
        return blocking(() -> imageResult(request));
    }

    @Override
    public Mono<VideoSubmission> submitVideo(VideoRequest request) {
        return blocking(() -> videoSubmission(request));
    }

    @Override
    public Mono<VideoTask> videoTask(VideoReference reference) {
        return blocking(() -> videoTaskResult(reference));
    }

    @Override
    public Mono<Void> cancelVideo(VideoReference reference) {
        return blocking(() -> {
            new VideoSynthesis(reference.baseUrl())
                    .cancel(reference.taskId(), reference.apiKey());
            return null;
        });
    }

    @Override
    public Mono<SpeechResult> speech(SpeechRequest request) {
        return blocking(() -> speechResult(request));
    }

    private static ImageResult imageResult(ImageRequest request) throws Exception {
        if (!request.inputImages().isEmpty()) {
            return imageEditResult(request);
        }
        var content = List.<Map<String, Object>>of(Map.of("text", request.prompt()));
        var message = ImageGenerationMessage.builder().role("user").content(content).build();
        var param = ImageGenerationParam.builder()
                .apiKey(request.apiKey())
                .model(request.model())
                .messages(List.of(message))
                .size(request.size())
                .n(request.quantity())
                .build();
        var result = new ImageGeneration(PROTOCOL, request.baseUrl()).call(param);
        return new ImageResult(result.getRequestId(), imageContent(result));
    }

    private static ImageResult imageEditResult(ImageRequest request) throws Exception {
        var content = new ArrayList<Map<String, Object>>();
        for (var image : request.inputImages()) {
            content.add(Map.of("image", image));
        }
        content.add(Map.of("text", request.prompt()));
        var message = MultiModalMessage.builder().role("user").content(content).build();
        var param = QwenImageEditParam.builder()
                .apiKey(request.apiKey())
                .model(request.model())
                .messages(List.of(message))
                .size(request.size())
                .n(request.quantity())
                .build();
        var result = new MultiModalConversation(PROTOCOL, request.baseUrl()).call(param);
        return new ImageResult(result.getRequestId(), imageContent(result));
    }

    private static List<ImageContent> imageContent(
            com.alibaba.dashscope.aigc.imagegeneration.ImageGenerationResult result) {
        var output = result.getOutput();
        if (output == null || output.getChoices() == null) {
            return List.of();
        }
        var content = new ArrayList<ImageContent>();
        for (var choice : output.getChoices()) {
            if (choice == null
                    || choice.getMessage() == null
                    || choice.getMessage().getContent() == null) {
                continue;
            }
            content.addAll(imageContent(choice.getMessage().getContent()));
        }
        return List.copyOf(content);
    }

    static List<ImageContent> imageContent(MultiModalConversationResult result) {
        var output = result == null ? null : result.getOutput();
        if (output == null || output.getChoices() == null) {
            return List.of();
        }
        var content = new ArrayList<ImageContent>();
        for (var choice : output.getChoices()) {
            if (choice == null || choice.getMessage() == null) {
                continue;
            }
            content.addAll(imageContent(choice.getMessage().getContent()));
        }
        return List.copyOf(content);
    }

    private static List<ImageContent> imageContent(List<Map<String, Object>> items) {
        if (items == null) {
            return List.of();
        }
        var content = new ArrayList<ImageContent>();
        for (var item : items) {
            if (item == null) {
                continue;
            }
            for (var entry : item.entrySet()) {
                if (!(entry.getValue() instanceof String value) || !StringUtils.hasText(value)) {
                    continue;
                }
                var text = value.trim();
                if (text.startsWith("http://") || text.startsWith("https://")) {
                    content.add(new ImageContent(text, null));
                } else if (text.startsWith("data:") || "image".equals(entry.getKey())) {
                    content.add(new ImageContent(null, text));
                }
            }
        }
        return List.copyOf(content);
    }

    private static VideoSubmission videoSubmission(VideoRequest request) throws Exception {
        var param = Wan3VideoParam.builder()
                .apiKey(request.apiKey())
                .model(request.model())
                .prompt(request.prompt())
                .resolution(request.resolution())
                .duration(request.duration())
                .ratio(request.ratio())
                .audio(request.audio())
                .referenceTaskType(request.referenceTaskType())
                .build();
        if (request.media() != null && !request.media().isEmpty()) {
            var media = new ArrayList<VideoSynthesisParam.Media>();
            for (var item : request.media()) {
                media.add(VideoSynthesisParam.Media.builder()
                        .type(item.type())
                        .url(item.url())
                        .build());
            }
            param.setMedia(media);
        }
        var result = new VideoSynthesis(request.baseUrl()).asyncCall(param);
        var output = result.getOutput();
        return new VideoSubmission(
                output == null ? null : output.getTaskId(), result.getRequestId());
    }

    private static VideoTask videoTaskResult(VideoReference reference) throws Exception {
        var result = new VideoSynthesis(reference.baseUrl())
                .fetch(reference.taskId(), reference.apiKey());
        var output = result.getOutput();
        var taskId = output == null ? null : output.getTaskId();
        var status = output == null ? null : output.getTaskStatus();
        var videoUrl = output == null ? null : output.getVideoUrl();
        var code = output == null ? null : output.getCode();
        var message = output == null ? null : output.getMessage();
        return new VideoTask(
                StringUtils.hasText(taskId) ? taskId : reference.taskId(),
                status,
                videoUrl,
                StringUtils.hasText(code) ? code : result.getCode(),
                StringUtils.hasText(message) ? message : result.getMessage());
    }

    private static SpeechResult speechResult(SpeechRequest request) throws Exception {
        var param = speechParam(request);
        param.validate();
        var option = ApiServiceOption.builder()
                .protocol(Protocol.HTTP)
                .httpMethod(HttpMethod.POST)
                .streamingMode(StreamingMode.NONE)
                .outputMode(OutputMode.ACCUMULATE)
                .taskGroup(AUDIO_TASK_GROUP)
                .task(SPEECH_SYNTHESIS_TASK)
                .function(SPEECH_SYNTHESIZER_FUNCTION)
                .isSSE(false)
                .isAsyncTask(false)
                .baseHttpUrl(request.baseUrl())
                .build();
        var api = new SynchronizeHalfDuplexApi<HttpSpeechSynthesisParam>(option);
        return speechOutput(api.call(param));
    }

    static HttpSpeechSynthesisParam speechParam(SpeechRequest request) {
        var builder = HttpSpeechSynthesisParam.builder()
                .apiKey(request.apiKey())
                .model(request.model())
                .text(request.text())
                .voice(request.voice())
                .format(request.format())
                .sampleRate(SPEECH_SAMPLE_RATE)
                .volume(request.volume())
                .rate(request.rate() == null ? null : request.rate().floatValue());
        var languageHint = DashScopeLanguageHints.normalize(request.language());
        if (languageHint != null) {
            builder.parameter("language_hints", List.of(languageHint));
        }
        if (StringUtils.hasText(request.instruction())) {
            builder.parameter("instruction", request.instruction().trim());
        }
        return builder.build();
    }

    static SpeechResult speechOutput(DashScopeResult result) {
        if (StringUtils.hasText(result.getCode())) {
            throw new ApiException(Status.builder()
                    .statusCode(result.getStatusCode() == null ? 400 : result.getStatusCode())
                    .code(result.getCode())
                    .message(result.getMessage())
                    .requestId(result.getRequestId())
                    .build());
        }
        var output = result.getOutput() instanceof JsonObject json ? json : null;
        var audio = output == null || !output.has("audio") || !output.get("audio").isJsonObject()
                ? null
                : output.getAsJsonObject("audio");
        return new SpeechResult(
                result.getRequestId(), jsonText(audio, "url"), jsonText(audio, "data"));
    }

    private static String jsonText(JsonObject node, String key) {
        var value = node == null ? null : node.get(key);
        return value == null || value.isJsonNull() || !value.isJsonPrimitive()
                ? null
                : value.getAsString();
    }

    private static <T> Mono<T> blocking(Callable<T> callable) {
        return Mono.fromCallable(callable).subscribeOn(Schedulers.boundedElastic());
    }

    // 图像编辑只发送 size 与 n，不能带入 SDK 默认的 enable_search。
    @SuperBuilder
    static final class QwenImageEditParam extends MultiModalConversationParam {

        @Override
        public Map<String, Object> getParameters() {
            var params = new HashMap<String, Object>();
            if (getSize() != null) {
                params.put("size", getSize());
            }
            if (getN() != null) {
                params.put("n", getN());
            }
            return params;
        }
    }

    // Wan3 不接受 extend_prompt 与 with_audio，音频开关位于 parameters.audio。
    @SuperBuilder
    static final class Wan3VideoParam extends VideoSynthesisParam {

        private String referenceTaskType;

        @Override
        public JsonObject getInput() {
            var input = new JsonObject();
            if (StringUtils.hasText(getPrompt())) {
                input.addProperty("prompt", getPrompt());
            }
            var media = getMedia();
            if (media != null && !media.isEmpty()) {
                var items = new JsonArray();
                for (var item : media) {
                    if (item == null
                            || !StringUtils.hasText(item.getType())
                            || !StringUtils.hasText(item.getUrl())) {
                        continue;
                    }
                    var node = new JsonObject();
                    node.addProperty("type", item.getType());
                    node.addProperty("url", item.getUrl());
                    items.add(node);
                }
                if (!items.isEmpty()) {
                    input.add("media", items);
                }
            }
            return input;
        }

        @Override
        public Map<String, Object> getParameters() {
            var params = new HashMap<String, Object>();
            if (getDuration() != null) {
                params.put("duration", getDuration());
            }
            if (StringUtils.hasText(getResolution())) {
                params.put("resolution", getResolution());
            }
            if (StringUtils.hasText(getRatio())) {
                params.put("ratio", getRatio());
            }
            if (getAudio() != null) {
                params.put("audio", getAudio());
            }
            if (StringUtils.hasText(referenceTaskType)) {
                params.put("reference_task_type", referenceTaskType);
            }
            if (getExtraInputs() != null) {
                params.putAll(getExtraInputs());
            }
            return params;
        }
    }

}
