package cn.tolim.pudans.core.ai.catalog;

import cn.tolim.pudans.contract.ai.dto.AiOfficialModelItem;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;

@Component
public class AiOfficialModelDirectory {

    private static final Map<String, List<MatrixEntry>> MATRIX = matrix();

    // 上游键集合为空表示该供应商下该能力的模型全部计入官方矩阵。
    private record MatrixEntry(String provider, Set<String> upstreamKeys) {

        boolean matches(String candidateProvider, String upstreamKey) {
            return provider.equalsIgnoreCase(candidateProvider)
                    && (upstreamKeys.isEmpty() || upstreamKeys.contains(upstreamKey));
        }
    }

    private static Map<String, List<MatrixEntry>> matrix() {
        var matrix = new LinkedHashMap<String, List<MatrixEntry>>();
        matrix.put("chat", List.of(
                new MatrixEntry("deepseek", Set.of()),
                new MatrixEntry("minimax", Set.of()),
                new MatrixEntry("tokenhub", Set.of())));
        matrix.put("image", List.of(
                new MatrixEntry("minimax", Set.of("MiniMax-H3-Image", "MiniMax-H3-Image-Highspeed")),
                new MatrixEntry("dashscope", Set.of("qwen-image-2.0-pro", "qwen-image-3.0-pro"))));
        matrix.put("video", List.of(
                new MatrixEntry(
                        "minimax",
                        Set.of("MiniMax-H3", "MiniMax-H3-Highspeed", "MiniMax-H3-Lite", "MiniMax-H3-Max")),
                new MatrixEntry("dashscope", Set.of("wan3.0-video", "wan3.0-video-prime"))));
        matrix.put("audio", List.of(
                new MatrixEntry("dashscope", Set.of("qwen-audio-3.1-tts-plus", "qwen-audio-3.1-tts-flash"))));
        matrix.put("embedding", List.of(
                new MatrixEntry("dashscope", Set.of("qwen3.7-text-embedding", "qwen3.7-text-embedding-flash")),
                new MatrixEntry("tokenhub", Set.of())));
        matrix.put("rerank", List.of(new MatrixEntry("dashscope", Set.of("qwen3.7-text-rerank"))));
        return Collections.unmodifiableMap(matrix);
    }

    // 能力计数、下钻列表与前台白名单共用这一份矩阵。
    public List<AiOfficialModelItem> items() {
        var items = new ArrayList<AiOfficialModelItem>();
        MATRIX.forEach((capability, entries) -> {
            for (var entry : entries) {
                items.add(new AiOfficialModelItem(
                        capability, entry.provider(), List.copyOf(entry.upstreamKeys())));
            }
        });
        return List.copyOf(items);
    }

    public Set<String> capabilities() {
        return MATRIX.keySet();
    }

    public boolean official(String capability, String provider, String upstreamModelKey) {
        var entries = MATRIX.get(capability);
        if (entries == null || provider == null || upstreamModelKey == null) {
            return false;
        }
        return entries.stream().anyMatch(entry -> entry.matches(provider, upstreamModelKey));
    }
}
