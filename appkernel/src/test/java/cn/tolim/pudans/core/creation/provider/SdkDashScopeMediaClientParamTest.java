package cn.tolim.pudans.core.creation.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.alibaba.dashscope.aigc.multimodalconversation.MultiModalConversationResult;
import com.alibaba.dashscope.aigc.videosynthesis.VideoSynthesisParam;
import com.alibaba.dashscope.common.DashScopeResult;
import com.alibaba.dashscope.common.MultiModalMessage;
import com.alibaba.dashscope.exception.ApiException;
import com.alibaba.dashscope.exception.InputRequiredException;
import com.google.gson.JsonParser;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SdkDashScopeMediaClientParamTest {

    @Test
    void buildsSpeechInputWithTextVoiceAndWavFormat() throws Exception {
        var param = SdkDashScopeMediaClient.speechParam(
                speechRequest("你好", "Cherry", "wav", null, null, null, null));
        var body = param.getHttpBody();
        var input = body.getAsJsonObject("input");

        assertThat(body.has("parameters")).isFalse();
        assertThat(input.keySet())
                .containsExactlyInAnyOrder(
                        "text", "voice", "format", "sample_rate", "pitch");
        assertThat(input.get("text").getAsString()).isEqualTo("你好");
        assertThat(input.get("voice").getAsString()).isEqualTo("Cherry");
        assertThat(input.get("format").getAsString()).isEqualTo("wav");
        assertThat(input.get("sample_rate").getAsInt()).isEqualTo(22050);
        assertThat(input.has("rate")).isFalse();
        assertThat(input.has("volume")).isFalse();
    }

    @Test
    void buildsSpeechInputWithRateVolumeLanguageAndInstruction() throws Exception {
        var param = SdkDashScopeMediaClient.speechParam(
                speechRequest("你好", "Cherry", "wav", 1.2, 80, "zh", "温柔一些"));
        var input = param.getHttpBody().getAsJsonObject("input");
        var languageHints = input.getAsJsonArray("language_hints");

        assertThat(input.keySet())
                .containsExactlyInAnyOrder(
                        "text",
                        "voice",
                        "format",
                        "rate",
                        "volume",
                        "sample_rate",
                        "pitch",
                        "language_hints",
                        "instruction");
        assertThat(input.get("rate").getAsFloat()).isEqualTo(1.2f);
        assertThat(input.get("volume").getAsInt()).isEqualTo(80);
        assertThat(languageHints).hasSize(1);
        assertThat(languageHints.get(0).getAsString()).isEqualTo("zh");
        assertThat(input.get("instruction").getAsString()).isEqualTo("温柔一些");
    }

    @Test
    void normalizesBcp47SpeechLanguageToProviderCode() throws Exception {
        var param = SdkDashScopeMediaClient.speechParam(
                speechRequest("你好", "Cherry", "wav", null, null, "zh-CN", null));
        var languageHints = param.getHttpBody()
                .getAsJsonObject("input")
                .getAsJsonArray("language_hints");

        assertThat(languageHints).hasSize(1);
        assertThat(languageHints.get(0).getAsString()).isEqualTo("zh");
    }

    @Test
    void omitsBlankOptionalSpeechInputs() throws Exception {
        var param = SdkDashScopeMediaClient.speechParam(
                speechRequest("你好", "Cherry", "wav", null, null, " ", " "));
        var input = param.getHttpBody().getAsJsonObject("input");

        assertThat(input.has("language_hints")).isFalse();
        assertThat(input.has("instruction")).isFalse();
    }

    @Test
    void rejectsBlankSpeechText() {
        var param = SdkDashScopeMediaClient.speechParam(
                speechRequest(" ", "Cherry", "wav", null, null, null, null));

        assertThatThrownBy(param::validate).isInstanceOf(InputRequiredException.class);
    }

    @Test
    void extractsSpeechAudioUrlFromProviderOutput() {
        var dashScopeResult = new DashScopeResult();
        dashScopeResult.setRequestId("request-1");
        dashScopeResult.setOutput(JsonParser.parseString("""
                {"audio": {"url": "https://cdn.example/speech.wav", "id": "audio-1"}}
                """)
                .getAsJsonObject());

        assertThat(SdkDashScopeMediaClient.speechOutput(dashScopeResult))
                .isEqualTo(new DashScopeMediaClient.SpeechResult(
                        "request-1", "https://cdn.example/speech.wav", null));
    }

    @Test
    void rejectsProviderOutputWithErrorCode() {
        var dashScopeResult = new DashScopeResult();
        dashScopeResult.setRequestId("request-1");
        dashScopeResult.setCode("InvalidParameter");
        dashScopeResult.setMessage("voice is invalid");

        assertThatThrownBy(() -> SdkDashScopeMediaClient.speechOutput(dashScopeResult))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void buildsWan3ParametersWithoutUnsupportedFields() throws Exception {
        var media = VideoSynthesisParam.Media.builder()
                .type("image")
                .url("https://example.test/reference.png")
                .build();
        var param = SdkDashScopeMediaClient.Wan3VideoParam.builder()
                .apiKey("key")
                .model("wan3.0-video")
                .prompt("镜头缓慢推进")
                .resolution("720P")
                .duration(4)
                .ratio("16:9")
                .audio(false)
                .build();
        param.setMedia(List.of(media));

        var input = param.getInput();
        var parameters = param.getParameters();

        assertThat(input.get("prompt").getAsString()).isEqualTo("镜头缓慢推进");
        assertThat(input.getAsJsonArray("media")).hasSize(1);
        assertThat(input.getAsJsonArray("media")
                        .get(0)
                        .getAsJsonObject()
                        .get("type")
                        .getAsString())
                .isEqualTo("image");
        assertThat(parameters)
                .containsEntry("resolution", "720P")
                .containsEntry("duration", 4)
                .containsEntry("ratio", "16:9")
                .containsEntry("audio", false)
                .doesNotContainKeys("extend_prompt", "with_audio", "reference_task_type");
    }

    @Test
    void buildsHappyWanReferenceTaskParameters() {
        var param = SdkDashScopeMediaClient.Wan3VideoParam.builder()
                .apiKey("key")
                .model("happywan-prime")
                .prompt("把视频中的天空换成晚霞")
                .resolution("1080P")
                .duration(-1)
                .ratio("adaptive")
                .audio(true)
                .referenceTaskType("edit")
                .build();

        var parameters = param.getParameters();

        assertThat(parameters)
                .containsEntry("reference_task_type", "edit")
                .containsEntry("duration", -1)
                .containsEntry("ratio", "adaptive");
    }

    @Test
    void buildsImageEditContentInOrderWithOnlySupportedParameters() {
        var message = MultiModalMessage.builder()
                .role("user")
                .content(List.of(
                        Map.of("image", "data:image/png;base64,AAA"),
                        Map.of("image", "data:image/webp;base64,BBB"),
                        Map.of("text", "合成两张图片")))
                .build();
        var param = SdkDashScopeMediaClient.QwenImageEditParam.builder()
                .apiKey("key")
                .model("qwen-image-2.0-pro")
                .messages(List.of(message))
                .size("1328*1328")
                .n(2)
                .build();

        var body = param.getHttpBody();
        var messages = body.getAsJsonObject("input").getAsJsonArray("messages");
        var content = messages.get(0).getAsJsonObject().getAsJsonArray("content");
        var parameters = body.getAsJsonObject("parameters");

        assertThat(messages).hasSize(1);
        assertThat(messages.get(0).getAsJsonObject().get("role").getAsString())
                .isEqualTo("user");
        assertThat(content).hasSize(3);
        assertThat(content.get(0).getAsJsonObject().get("image").getAsString())
                .isEqualTo("data:image/png;base64,AAA");
        assertThat(content.get(1).getAsJsonObject().get("image").getAsString())
                .isEqualTo("data:image/webp;base64,BBB");
        assertThat(content.get(2).getAsJsonObject().get("text").getAsString())
                .isEqualTo("合成两张图片");
        assertThat(parameters.keySet()).containsExactlyInAnyOrder("size", "n");
        assertThat(parameters.get("size").getAsString()).isEqualTo("1328*1328");
        assertThat(parameters.get("n").getAsInt()).isEqualTo(2);
        assertThat(parameters.has("enable_search")).isFalse();
    }

    @Test
    void omitsImageEditSizeWhenFollowingTheInputImage() {
        var message = MultiModalMessage.builder()
                .role("user")
                .content(List.of(
                        Map.of("image", "data:image/png;base64,AAA"),
                        Map.of("text", "保持原图比例")))
                .build();
        var param = SdkDashScopeMediaClient.QwenImageEditParam.builder()
                .apiKey("key")
                .model("qwen-image-2.0")
                .messages(List.of(message))
                .n(1)
                .build();

        assertThat(param.getParameters())
                .containsExactly(Map.entry("n", 1))
                .doesNotContainKeys("enable_search", "size");
    }

    @Test
    void extractsImageEditResultsFromMultimodalChoices() {
        var dashScopeResult = new DashScopeResult();
        dashScopeResult.setRequestId("request-1");
        dashScopeResult.setOutput(JsonParser.parseString("""
                {
                  "choices": [
                    {
                      "message": {
                        "role": "assistant",
                        "content": [
                          {"image": "https://cdn.example/edited.png"}
                        ]
                      }
                    }
                  ]
                }
                """)
                .getAsJsonObject());

        var result = MultiModalConversationResult.fromDashScopeResult(dashScopeResult);

        assertThat(SdkDashScopeMediaClient.imageContent(result))
                .containsExactly(new DashScopeMediaClient.ImageContent(
                        "https://cdn.example/edited.png", null));
    }

    private static DashScopeMediaClient.SpeechRequest speechRequest(
            String text,
            String voice,
            String format,
            Double rate,
            Integer volume,
            String language,
            String instruction) {
        return new DashScopeMediaClient.SpeechRequest(
                "https://dashscope.aliyuncs.com/api/v1",
                "key",
                "qwen-audio-3.1-tts-plus",
                text,
                voice,
                format,
                rate,
                volume,
                language,
                instruction);
    }
}
