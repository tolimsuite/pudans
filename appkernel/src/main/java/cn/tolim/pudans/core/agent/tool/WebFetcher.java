package cn.tolim.pudans.core.agent.tool;

import cn.tolim.pudans.core.webhook.OutboundRequestValidator;
import cn.tolim.pudans.core.webhook.ValidatingAddressResolverGroup;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.properties.AiProperties;
import io.netty.channel.ChannelOption;
import java.net.URI;
import java.util.concurrent.TimeoutException;
import org.jsoup.Jsoup;
import org.springframework.core.io.buffer.DataBufferLimitException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.reactive.function.client.ExchangeStrategies;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;
import reactor.netty.http.client.HttpClient;

@Component
public class WebFetcher {

    private static final int MAX_URL_CHARS = 8192;

    private static final String ACCEPT =
            "text/html,application/xhtml+xml,application/xml,text/plain,application/json;q=0.9,*/*;q=0.8";

    private final WebClient webClient;

    private final OutboundRequestValidator validator;

    private final AiProperties.WebFetch properties;

    public WebFetcher(AiProperties properties, OutboundRequestValidator validator) {
        this.properties = properties.getWebFetch();
        this.validator = validator;
        var httpClient = HttpClient.create()
                .option(
                        ChannelOption.CONNECT_TIMEOUT_MILLIS,
                        Math.toIntExact(this.properties.getConnectTimeout().toMillis()))
                .responseTimeout(this.properties.getResponseTimeout())
                .resolver(new ValidatingAddressResolverGroup(validator))
                .followRedirect(true);
        var strategies = ExchangeStrategies.builder()
                .codecs(codecs -> codecs.defaultCodecs()
                        .maxInMemorySize(Math.toIntExact(this.properties.getMaxBytes().toBytes())))
                .build();
        this.webClient = WebClient.builder()
                .clientConnector(new ReactorClientHttpConnector(httpClient))
                .exchangeStrategies(strategies)
                .defaultHeader(HttpHeaders.USER_AGENT, this.properties.getUserAgent())
                .defaultHeader(HttpHeaders.ACCEPT, ACCEPT)
                .defaultHeader(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN,zh;q=0.9,en;q=0.8")
                .build();
    }

    // 抓取公网 HTTP(S) 页面并提取标题与正文。
    public Mono<Page> fetch(String url) {
        return Mono.fromCallable(() -> validate(url))
                .subscribeOn(Schedulers.boundedElastic())
                .flatMap(target -> webClient
                        .get()
                        .uri(target)
                        .retrieve()
                        .bodyToMono(String.class)
                        .switchIfEmpty(Mono.error(new ApiException(
                                HttpStatus.BAD_GATEWAY,
                                "agent-web-fetch-empty",
                                "网页返回空内容。")))
                        .map(body -> page(target.toString(), body))
                        .timeout(this.properties.getResponseTimeout().plusSeconds(1))
                        .onErrorMap(
                                TimeoutException.class,
                                error -> new ApiException(
                                        HttpStatus.GATEWAY_TIMEOUT,
                                        "agent-web-fetch-timeout",
                                        "网页抓取超时。",
                                        error))
                        .onErrorMap(
                                DataBufferLimitException.class,
                                error -> new ApiException(
                                        HttpStatus.PAYLOAD_TOO_LARGE,
                                        "agent-web-fetch-too-large",
                                        "网页内容超过大小限制。",
                                        error))
                        .onErrorMap(
                                WebClientResponseException.class,
                                error -> new ApiException(
                                        HttpStatus.BAD_GATEWAY,
                                        "agent-web-fetch-failed",
                                        "网页抓取失败，HTTP " + error.getStatusCode().value() + "。",
                                        error))
                        .onErrorMap(
                                WebClientRequestException.class,
                                error -> new ApiException(
                                        HttpStatus.BAD_GATEWAY,
                                        "agent-web-fetch-failed",
                                        "网页抓取失败。",
                                        error)));
    }

    static Page page(String url, String body) {
        var document = Jsoup.parse(body, url);
        document.select("script,style,noscript,template,svg").remove();
        var content = document.body() == null ? document.text() : document.body().text();
        return new Page(url, document.title(), content.trim());
    }

    private URI validate(String url) {
        if (!StringUtils.hasText(url) || url.length() > MAX_URL_CHARS) {
            throw invalid("网页地址不能为空且不能超过 8192 个字符。");
        }
        try {
            validator.validate(url, "网页地址");
        } catch (IllegalArgumentException error) {
            throw invalid(error.getMessage());
        }
        var target = URI.create(url.trim());
        if (target.getUserInfo() != null) {
            throw invalid("网页地址不能包含用户信息。");
        }
        return target;
    }

    private static ApiException invalid(String message) {
        return new ApiException(
                HttpStatus.BAD_REQUEST, "agent-web-request-invalid", message);
    }

    public record Page(String url, String title, String content) {}
}
