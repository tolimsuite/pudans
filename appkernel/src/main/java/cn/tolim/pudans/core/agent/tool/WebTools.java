package cn.tolim.pudans.core.agent.tool;

import cn.tolim.pudans.contract.ai.dto.AiFetchRequest;
import cn.tolim.pudans.contract.ai.dto.AiSearchRequest;
import cn.tolim.pudans.contract.ai.dto.AiSearchResult;
import cn.tolim.pudans.core.ai.gateway.AiChannels;
import cn.tolim.pudans.core.ai.provider.deepseek.DeepSeekGateway;
import cn.tolim.pudans.infra.exception.ApiException;
import dev.langchain4j.agent.tool.ToolSpecification;
import dev.langchain4j.model.chat.request.json.JsonIntegerSchema;
import dev.langchain4j.model.chat.request.json.JsonObjectSchema;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class WebTools {

    public static final String SEARCH = "web_search";

    public static final String FETCH = "web_fetch";

    private static final String PROVIDER = "deepseek";

    private static final int DEFAULT_SEARCH_COUNT = 5;

    private static final int MAX_SEARCH_COUNT = 10;

    private static final int MAX_QUERY_CHARS = 128;

    private static final int MAX_SUMMARY_CHARS = 2_000;

    private static final int MAX_FETCH_CHARS = 20_000;

    private final AiChannels channels;

    private final DeepSeekGateway gateway;

    // 向聊天模型声明真实的联网搜索参数。
    public ToolSpecification searchSpecification() {
        return ToolSpecification.builder()
                .name(SEARCH)
                .description(
                        "Search the live web through the configured DeepSeek search API. "
                                + "Returns real result titles, URLs and summaries.")
                .parameters(JsonObjectSchema.builder()
                        .addStringProperty("query", "Search query, up to 128 characters.")
                        .addProperty(
                                "count",
                                JsonIntegerSchema.builder()
                                        .description("Number of results, 1 to 10, defaults to 5.")
                                        .build())
                        .required("query")
                        .build())
                .build();
    }

    // 向聊天模型声明真实的网页抓取参数。
    public ToolSpecification fetchSpecification() {
        return ToolSpecification.builder()
                .name(FETCH)
                .description(
                        "Fetch a public HTTP or HTTPS page through the configured DeepSeek fetch API. "
                                + "Returns the real page title and text content.")
                .parameters(JsonObjectSchema.builder()
                        .addStringProperty("url", "Public HTTP or HTTPS page URL.")
                        .required("url")
                        .build())
                .build();
    }

    // 使用真实搜索渠道执行工具并把结果返回给模型。
    public Mono<Map<String, Object>> search(
            AgentToolContext toolContext, Map<String, Object> arguments) {
        return Mono.defer(() -> {
            if (toolContext == null) {
                return Mono.error(contextMissing());
            }
            var query = string(arguments, "query");
            if (!StringUtils.hasText(query)) {
                return Mono.error(invalid("搜索内容不能为空。"));
            }
            if (characters(query) > MAX_QUERY_CHARS) {
                return Mono.error(invalid("搜索内容不能超过 128 个字符。"));
            }
            var count = integer(arguments, "count", DEFAULT_SEARCH_COUNT, 1, MAX_SEARCH_COUNT);
            return Mono.just(count)
                    .flatMap(value -> channels.resolveActiveProvider(PROVIDER)
                            .flatMap(resolved -> gateway.search(
                                    resolved.channel(),
                                    resolved.credentials(),
                                    new AiSearchRequest(query, value, query, "", false)))
                            .map(response -> summary(query, response.results())));
        });
    }

    // 使用真实抓取渠道执行工具并把正文返回给模型。
    public Mono<Map<String, Object>> fetch(
            AgentToolContext toolContext, Map<String, Object> arguments) {
        return Mono.defer(() -> {
            if (toolContext == null) {
                return Mono.error(contextMissing());
            }
            var url = string(arguments, "url");
            if (!StringUtils.hasText(url)) {
                return Mono.error(invalid("网页地址不能为空。"));
            }
            return channels.resolveActiveProvider(PROVIDER)
                    .flatMap(resolved -> gateway.fetch(
                            resolved.channel(), resolved.credentials(), new AiFetchRequest(url)))
                    .map(response -> {
                        var result = new LinkedHashMap<String, Object>();
                        result.put("url", url);
                        result.put("title", text(response.title()));
                        result.put("content", bounded(response.content(), MAX_FETCH_CHARS));
                        return Map.copyOf(result);
                    });
        });
    }

    private static Map<String, Object> summary(
            String query, List<AiSearchResult> values) {
        var results = new ArrayList<Map<String, Object>>();
        for (var value : values) {
            var result = new LinkedHashMap<String, Object>();
            result.put("title", text(value.title()));
            result.put("url", text(value.url()));
            result.put("siteName", text(value.siteName()));
            result.put(
                    "summary",
                    bounded(
                            StringUtils.hasText(value.summary())
                                    ? value.summary()
                                    : value.snippet(),
                            MAX_SUMMARY_CHARS));
            if (value.date() != null) {
                result.put("date", value.date().toString());
            }
            results.add(Map.copyOf(result));
        }
        var payload = new LinkedHashMap<String, Object>();
        payload.put("query", query);
        payload.put("results", List.copyOf(results));
        return Map.copyOf(payload);
    }

    private static String text(String value) {
        return value == null ? "" : value;
    }

    private static String bounded(String value, int limit) {
        if (value == null || value.length() <= limit) {
            return value == null ? "" : value;
        }
        return value.substring(0, limit) + "\n\n（内容已截断）";
    }

    private static String string(Map<String, Object> arguments, String key) {
        var value = arguments == null ? null : arguments.get(key);
        return value == null ? "" : value.toString().trim();
    }

    private static int integer(
            Map<String, Object> arguments, String key, int fallback, int min, int max) {
        var value = arguments == null ? null : arguments.get(key);
        if (value == null) {
            return fallback;
        }
        int parsed;
        if (value instanceof Number number) {
            parsed = number.intValue();
        } else {
            try {
                parsed = Integer.parseInt(value.toString().trim());
            } catch (NumberFormatException error) {
                throw invalid("结果数量必须是整数。");
            }
        }
        if (parsed < min || parsed > max) {
            throw invalid("结果数量必须在 " + min + " 到 " + max + " 之间。");
        }
        return parsed;
    }

    private static int characters(String value) {
        return value.codePointCount(0, value.length());
    }

    private static ApiException invalid(String message) {
        return new ApiException(
                HttpStatus.BAD_REQUEST, "agent-web-request-invalid", message);
    }

    private static ApiException contextMissing() {
        return new ApiException(
                HttpStatus.CONFLICT,
                "agent-tool-context-missing",
                "联网工具缺少运行上下文。");
    }
}
