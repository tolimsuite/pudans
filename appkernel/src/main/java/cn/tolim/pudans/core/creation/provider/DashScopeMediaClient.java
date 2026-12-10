package cn.tolim.pudans.core.creation.provider;

import java.util.List;
import reactor.core.publisher.Mono;

// 隔离 DashScope SDK 的阻塞调用，便于网关测试和无 SDK 环境编译。
interface DashScopeMediaClient {

    Mono<ImageResult> image(ImageRequest request);

    Mono<VideoSubmission> submitVideo(VideoRequest request);

    Mono<VideoTask> videoTask(VideoReference reference);

    Mono<Void> cancelVideo(VideoReference reference);

    Mono<SpeechResult> speech(SpeechRequest request);

    record ImageRequest(
            String baseUrl,
            String apiKey,
            String model,
            String prompt,
            String size,
            Integer quantity,
            List<String> inputImages) {

        public ImageRequest {
            inputImages = inputImages == null ? List.of() : List.copyOf(inputImages);
        }
    }

    record ImageResult(String requestId, List<ImageContent> images) {}

    record ImageContent(String url, String base64) {}

    record VideoRequest(
            String baseUrl,
            String apiKey,
            String model,
            String prompt,
            String resolution,
            Integer duration,
            String ratio,
            Boolean audio,
            String referenceTaskType,
            List<Media> media) {}

    record Media(String type, String url) {}

    record VideoSubmission(String taskId, String requestId) {}

    record VideoReference(String baseUrl, String apiKey, String taskId) {}

    record VideoTask(
            String taskId,
            String status,
            String videoUrl,
            String code,
            String message) {}

    record SpeechRequest(
            String baseUrl,
            String apiKey,
            String model,
            String text,
            String voice,
            String format,
            Double rate,
            Integer volume,
            String language,
            String instruction) {}

    record SpeechResult(String requestId, String url, String base64) {}
}
