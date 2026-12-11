package cn.tolim.pudans.core.agent.tool;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.infra.exception.ApiException;
import dev.langchain4j.web.search.WebSearchInformationResult;
import dev.langchain4j.web.search.WebSearchOrganicResult;
import dev.langchain4j.web.search.WebSearchRequest;
import dev.langchain4j.web.search.WebSearchResults;
import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class WebToolsTest {

    @Mock
    WebSearchGateway searchGateway;

    @Mock
    WebFetcher webFetcher;

    private WebTools tools;

    private AgentToolContext context;

    @BeforeEach
    void setUp() {
        tools = new WebTools(searchGateway, webFetcher);
        context = new AgentToolContext(
                UUID.randomUUID(), UUID.randomUUID(), "owner", "index", Set.of("member"));
    }

    @Test
    void searchesWithThePlatformSearchServiceAndReturnsResultMetadata() {
        when(searchGateway.search(any()))
                .thenReturn(Mono.just(new WebSearchResults(
                        WebSearchInformationResult.from(1L),
                        List.of(WebSearchOrganicResult.from(
                                "今日天气",
                                URI.create("https://example.com/weather"),
                                "今日晴，最高 25 度。",
                                null)))));

        StepVerifier.create(tools.search(context, Map.of("query", "今日天气", "count", 3)))
                .assertNext(result -> {
                    assertThat(result).containsEntry("query", "今日天气");
                    var results = (List<?>) result.get("results");
                    assertThat(results).hasSize(1);
                    assertThat((Map<String, Object>) results.getFirst())
                            .containsEntry("title", "今日天气")
                            .containsEntry("url", "https://example.com/weather")
                            .containsEntry("siteName", "example.com")
                            .containsEntry("summary", "今日晴，最高 25 度。");
                })
                .verifyComplete();

        var request = ArgumentCaptor.forClass(WebSearchRequest.class);
        verify(searchGateway).search(request.capture());
        assertThat(request.getValue().searchTerms()).isEqualTo("今日天气");
        assertThat(request.getValue().maxResults()).isEqualTo(3);
    }

    @Test
    void fetchesTheRealPageAndReturnsTitleAndContent() {
        when(webFetcher.fetch("https://example.com"))
                .thenReturn(Mono.just(new WebFetcher.Page(
                        "https://example.com", "Example Domain", "示例正文")));

        StepVerifier.create(tools.fetch(context, Map.of("url", "https://example.com")))
                .assertNext(result -> assertThat(result)
                        .containsEntry("url", "https://example.com")
                        .containsEntry("title", "Example Domain")
                        .containsEntry("content", "示例正文"))
                .verifyComplete();
    }

    @Test
    void normalizesMissingSearchAndFetchMetadataWithoutFailingTheTool() {
        when(searchGateway.search(any()))
                .thenReturn(Mono.just(new WebSearchResults(
                        WebSearchInformationResult.from(1L),
                        List.of(WebSearchOrganicResult.from(
                                "Pudans", URI.create("https://pudans.example"), null, null)))));
        when(webFetcher.fetch("https://example.com"))
                .thenReturn(Mono.just(new WebFetcher.Page("https://example.com", null, null)));

        StepVerifier.create(tools.search(context, Map.of("query", "Pudans")))
                .assertNext(result -> {
                    var results = (List<?>) result.get("results");
                    assertThat((Map<String, Object>) results.getFirst())
                            .containsEntry("title", "Pudans")
                            .containsEntry("url", "https://pudans.example")
                            .containsEntry("siteName", "pudans.example")
                            .containsEntry("summary", "");
                })
                .verifyComplete();
        StepVerifier.create(tools.fetch(context, Map.of("url", "https://example.com")))
                .assertNext(result -> assertThat(result)
                        .containsEntry("title", "")
                        .containsEntry("content", ""))
                .verifyComplete();
    }

    @Test
    void rejectsAnEmptySearchQueryBeforeCallingTheSearchService() {
        StepVerifier.create(tools.search(context, Map.of()))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("agent-web-request-invalid");
                })
                .verify();

        verifyNoInteractions(searchGateway, webFetcher);
    }

    @Test
    void rejectsAnEmptyFetchUrlBeforeCallingTheFetchService() {
        StepVerifier.create(tools.fetch(context, Map.of()))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("agent-web-request-invalid");
                })
                .verify();

        verifyNoInteractions(searchGateway, webFetcher);
    }
}
