package cn.tolim.pudans.core.agent.tool;

import static org.assertj.core.api.Assertions.assertThat;

import cn.tolim.pudans.core.webhook.OutboundRequestValidator;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.properties.AiProperties;
import org.junit.jupiter.api.Test;
import reactor.test.StepVerifier;

class WebFetcherTest {

    private final WebFetcher fetcher =
            new WebFetcher(new AiProperties(), new OutboundRequestValidator());

    @Test
    void rejectsUnsupportedSchemes() {
        StepVerifier.create(fetcher.fetch("ftp://example.com"))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("agent-web-request-invalid");
                })
                .verify();
    }

    @Test
    void rejectsPrivateAndLoopbackAddresses() {
        StepVerifier.create(fetcher.fetch("http://127.0.0.1"))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("agent-web-request-invalid");
                })
                .verify();
    }

    @Test
    void rejectsCredentialsInTheUrl() {
        StepVerifier.create(fetcher.fetch("https://user@example.com"))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("agent-web-request-invalid");
                })
                .verify();
    }

    @Test
    void extractsTheTitleAndReadableTextFromHtml() {
        var page = WebFetcher.page(
                "https://example.com",
                "<html><head><title>示例页面</title></head>"
                        + "<body><script>alert('x')</script><p>第一段 <b>正文</b></p></body></html>");

        assertThat(page.title()).isEqualTo("示例页面");
        assertThat(page.content()).isEqualTo("第一段 正文");
    }
}
