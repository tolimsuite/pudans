package cn.tolim.pudans.core.agent.tool;

import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.properties.AiProperties;
import dev.langchain4j.community.web.search.searxng.SearXNGWebSearchEngine;
import dev.langchain4j.web.search.WebSearchEngine;
import dev.langchain4j.web.search.WebSearchRequest;
import dev.langchain4j.web.search.WebSearchResults;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

@Component
public class WebSearchGateway {

    private final WebSearchEngine engine;

    @Autowired
    public WebSearchGateway(AiProperties properties) {
        this(engine(properties));
    }

    WebSearchGateway(WebSearchEngine engine) {
        this.engine = engine;
    }

    public boolean isConfigured() {
        return engine != null;
    }

    // 通过独立搜索服务查询，搜索能力不与聊天模型或渠道绑定。
    public Mono<WebSearchResults> search(WebSearchRequest request) {
        if (engine == null) {
            return Mono.error(new ApiException(
                    HttpStatus.CONFLICT,
                    "agent-web-search-not-configured",
                    "未配置联网搜索服务。"));
        }
        return Mono.fromCallable(() -> engine.search(request))
                .subscribeOn(Schedulers.boundedElastic())
                .onErrorMap(error -> new ApiException(
                        HttpStatus.BAD_GATEWAY,
                        "agent-web-search-failed",
                        "联网搜索失败。",
                        error));
    }

    private static WebSearchEngine engine(AiProperties properties) {
        var config = properties.getWebSearch();
        if (!config.isEnabled() || !StringUtils.hasText(config.getBaseUrl())) {
            return null;
        }
        return SearXNGWebSearchEngine.builder()
                .baseUrl(config.getBaseUrl().trim())
                .duration(config.getTimeout())
                .build();
    }
}
