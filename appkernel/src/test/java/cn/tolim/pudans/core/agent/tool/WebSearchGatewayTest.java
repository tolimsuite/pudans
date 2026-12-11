package cn.tolim.pudans.core.agent.tool;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.properties.AiProperties;
import dev.langchain4j.web.search.WebSearchEngine;
import dev.langchain4j.web.search.WebSearchInformationResult;
import dev.langchain4j.web.search.WebSearchOrganicResult;
import dev.langchain4j.web.search.WebSearchRequest;
import dev.langchain4j.web.search.WebSearchResults;
import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.Test;
import reactor.test.StepVerifier;

class WebSearchGatewayTest {

    @Test
    void reportsWhetherTheSearchServiceIsConfigured() {
        assertThat(new WebSearchGateway(new AiProperties()).isConfigured()).isFalse();
        assertThat(new WebSearchGateway(mock(WebSearchEngine.class)).isConfigured()).isTrue();
    }

    @Test
    void rejectsSearchWhenNoServiceIsConfigured() {
        var gateway = new WebSearchGateway(new AiProperties());

        StepVerifier.create(gateway.search(WebSearchRequest.from("Pudans")))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("agent-web-search-not-configured");
                })
                .verify();
    }

    @Test
    void searchesThroughTheConfiguredEngine() {
        var engine = mock(WebSearchEngine.class);
        var results = new WebSearchResults(
                WebSearchInformationResult.from(1L),
                List.of(WebSearchOrganicResult.from(
                        "Pudans", URI.create("https://pudans.example"), "摘要", null)));
        when(engine.search(any(WebSearchRequest.class))).thenReturn(results);
        var gateway = new WebSearchGateway(engine);
        var request = WebSearchRequest.from("Pudans");

        StepVerifier.create(gateway.search(request))
                .assertNext(value -> assertThat(value).isSameAs(results))
                .verifyComplete();

        verify(engine).search(request);
    }

    @Test
    void wrapsSearchEngineFailures() {
        var engine = mock(WebSearchEngine.class);
        when(engine.search(any(WebSearchRequest.class)))
                .thenThrow(new IllegalStateException("down"));
        var gateway = new WebSearchGateway(engine);

        StepVerifier.create(gateway.search(WebSearchRequest.from("Pudans")))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("agent-web-search-failed");
                })
                .verify();
    }
}
