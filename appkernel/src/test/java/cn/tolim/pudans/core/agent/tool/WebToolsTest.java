package cn.tolim.pudans.core.agent.tool;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.dto.AiFetchResponse;
import cn.tolim.pudans.contract.ai.dto.AiSearchRequest;
import cn.tolim.pudans.contract.ai.dto.AiSearchResponse;
import cn.tolim.pudans.contract.ai.dto.AiSearchResult;
import cn.tolim.pudans.core.ai.gateway.AiChannels;
import cn.tolim.pudans.core.ai.provider.deepseek.DeepSeekGateway;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelEntity;
import java.time.Instant;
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

    private static final Map<String, String> CREDENTIALS = Map.of("apiKey", "secret");

    @Mock
    AiChannels channels;

    @Mock
    DeepSeekGateway gateway;

    private WebTools tools;

    private AgentToolContext context;

    private AiChannelEntity channel;

    @BeforeEach
    void setUp() {
        tools = new WebTools(channels, gateway);
        context = new AgentToolContext(
                UUID.randomUUID(), UUID.randomUUID(), "owner", "index", Set.of("member"));
        channel = new AiChannelEntity();
        channel.setProvider("deepseek");
        channel.setStatus("active");
    }

    @Test
    void searchesWithTheRealProviderAndReturnsResultMetadata() {
        when(channels.resolveActiveProvider("deepseek"))
                .thenReturn(Mono.just(new AiChannels.ResolvedChannel(channel, CREDENTIALS)));
        when(gateway.search(any(), any(), any()))
                .thenReturn(Mono.just(new AiSearchResponse(List.of(new AiSearchResult(
                        2.4,
                        "今日天气",
                        "https://example.com/weather",
                        "晴",
                        "今日晴，最高 25 度。",
                        "",
                        "Example",
                        "",
                        Instant.parse("2026-12-02T00:00:00Z"),
                        3)))));

        StepVerifier.create(tools.search(context, Map.of("query", "今日天气", "count", 3)))
                .assertNext(result -> {
                    assertThat(result).containsEntry("query", "今日天气");
                    var results = (List<?>) result.get("results");
                    assertThat(results).hasSize(1);
                    assertThat((Map<String, Object>) results.getFirst())
                            .containsEntry("title", "今日天气")
                            .containsEntry("url", "https://example.com/weather")
                            .containsEntry("summary", "今日晴，最高 25 度。");
                })
                .verifyComplete();

        var request = ArgumentCaptor.forClass(AiSearchRequest.class);
        verify(gateway).search(eq(channel), eq(CREDENTIALS), request.capture());
        assertThat(request.getValue())
                .isEqualTo(new AiSearchRequest("今日天气", 3, "今日天气", "", false));
    }

    @Test
    void fetchesTheRealPageAndReturnsTitleAndContent() {
        when(channels.resolveActiveProvider("deepseek"))
                .thenReturn(Mono.just(new AiChannels.ResolvedChannel(channel, CREDENTIALS)));
        when(gateway.fetch(any(), any(), any()))
                .thenReturn(Mono.just(new AiFetchResponse("Example Domain", "示例正文")));

        StepVerifier.create(tools.fetch(context, Map.of("url", "https://example.com")))
                .assertNext(result -> assertThat(result)
                        .containsEntry("url", "https://example.com")
                        .containsEntry("title", "Example Domain")
                        .containsEntry("content", "示例正文"))
                .verifyComplete();
    }

    @Test
    void normalizesMissingProviderMetadataWithoutFailingTheTool() {
        when(channels.resolveActiveProvider("deepseek"))
                .thenReturn(Mono.just(new AiChannels.ResolvedChannel(channel, CREDENTIALS)));
        when(gateway.search(any(), any(), any()))
                .thenReturn(Mono.just(new AiSearchResponse(List.of(
                        new AiSearchResult(
                                null, null, null, null, null, null, null, null, null, null)))));
        when(gateway.fetch(any(), any(), any()))
                .thenReturn(Mono.just(new AiFetchResponse(null, null)));

        StepVerifier.create(tools.search(context, Map.of("query", "Pudans")))
                .assertNext(result -> {
                    var results = (List<?>) result.get("results");
                    assertThat((Map<String, Object>) results.getFirst())
                            .containsEntry("title", "")
                            .containsEntry("url", "")
                            .containsEntry("siteName", "")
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
    void rejectsAnEmptySearchQueryBeforeConnectingTheProvider() {
        StepVerifier.create(tools.search(context, Map.of()))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("agent-web-request-invalid");
                })
                .verify();

        verifyNoInteractions(gateway);
    }
}
