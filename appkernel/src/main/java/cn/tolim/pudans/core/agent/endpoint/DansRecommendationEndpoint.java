package cn.tolim.pudans.core.agent.endpoint;

import static org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder;
import static org.springdoc.core.fn.builders.parameter.Builder.parameterBuilder;

import cn.tolim.pudans.contract.agent.dto.DansRecommendationItem;
import cn.tolim.pudans.contract.agent.dto.DansRecommendationView;
import cn.tolim.pudans.extension.contract.ConfigMap;
import cn.tolim.pudans.extension.contract.ReactiveExtensionClient;
import cn.tolim.pudans.extension.contract.endpoint.CustomEndpoint;
import cn.tolim.pudans.infra.contract.utils.JsonUtils;
import cn.tolim.pudans.infra.exception.ApiException;
import com.fasterxml.jackson.core.type.TypeReference;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springdoc.webflux.core.fn.SpringdocRouteBuilder;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.reactive.function.server.ServerResponse;
import reactor.core.publisher.Mono;

@Slf4j
@Component
@RequiredArgsConstructor
public class DansRecommendationEndpoint implements CustomEndpoint {

    private static final String TAG = "DansRecommendationV1alpha1";

    private static final String CONFIG_MAP_NAME = "dans-recommendations";

    private static final String MODE_CHAT = "chat";

    private static final String MODE_WORK = "work";

    private static final Map<String, Integer> MODE_LIMITS = Map.of(MODE_CHAT, 4, MODE_WORK, 4);

    private static final TypeReference<List<DansRecommendationItem>> ITEMS = new TypeReference<>() {};

    private final ReactiveExtensionClient client;

    // 注册 DANS 首页推荐词随机抽取路由。
    @Override
    public RouterFunction<ServerResponse> endpoint() {
        return SpringdocRouteBuilder.route()
                .GET("/dans/-/recommendations", this::recommendations, builder -> builder
                        .operationId("getDansRecommendations")
                        .description("Randomly pick DANS home prompt recommendations for chat or work mode.")
                        .tag(TAG)
                        .parameter(parameterBuilder()
                                .in(ParameterIn.QUERY)
                                .name("mode")
                                .required(false)
                                .description("Recommendation mode: chat or work, defaults to chat.")
                                .implementation(String.class))
                        .response(responseBuilder().implementation(DansRecommendationView.class)))
                .build();
    }

    private Mono<ServerResponse> recommendations(ServerRequest request) {
        var mode = request.queryParam("mode").map(String::trim).filter(StringUtils::hasText).orElse(MODE_CHAT);
        var limit = MODE_LIMITS.get(mode);
        if (limit == null) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "dans-recommendation-mode-invalid", "不支持的推荐模式。"));
        }
        return client.fetch(ConfigMap.class, CONFIG_MAP_NAME)
                .map(configMap -> new DansRecommendationView(mode, pick(configMap, mode, limit)))
                .defaultIfEmpty(new DansRecommendationView(mode, List.of()))
                .flatMap(view -> ServerResponse.ok().bodyValue(view));
    }

    // 推荐池来自配置项，随机抽取后不重复。
    private static List<DansRecommendationItem> pick(ConfigMap configMap, String mode, int limit) {
        var data = configMap.getData() == null ? null : configMap.getData().get(mode);
        if (!StringUtils.hasText(data)) {
            return List.of();
        }
        List<DansRecommendationItem> pool;
        try {
            pool = JsonUtils.jsonToObject(data, ITEMS);
        } catch (RuntimeException e) {
            log.warn("忽略 [{}] 中格式错误的 {} 推荐池", CONFIG_MAP_NAME, mode);
            return List.of();
        }
        if (pool == null || pool.isEmpty()) {
            return List.of();
        }
        var shuffled = new ArrayList<>(pool);
        Collections.shuffle(shuffled, ThreadLocalRandom.current());
        return List.copyOf(shuffled.subList(0, Math.min(limit, shuffled.size())));
    }
}
