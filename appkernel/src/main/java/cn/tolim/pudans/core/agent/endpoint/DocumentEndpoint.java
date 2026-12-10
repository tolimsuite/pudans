package cn.tolim.pudans.core.agent.endpoint;

import static org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder;
import static org.springdoc.core.fn.builders.content.Builder.contentBuilder;
import static org.springdoc.core.fn.builders.requestbody.Builder.requestBodyBuilder;
import static org.springdoc.core.fn.builders.schema.Builder.schemaBuilder;

import cn.tolim.pudans.contract.agent.dto.DocumentGenerateRequest;
import cn.tolim.pudans.contract.agent.dto.DocumentGenerateResult;
import cn.tolim.pudans.core.agent.runtime.Documents;
import cn.tolim.pudans.extension.contract.endpoint.CustomEndpoint;
import cn.tolim.pudans.infra.utils.ReactiveRequestIdentity;
import lombok.RequiredArgsConstructor;
import org.springdoc.webflux.core.fn.SpringdocRouteBuilder;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.reactive.function.server.ServerResponse;
import org.springframework.web.server.ServerWebInputException;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class DocumentEndpoint implements CustomEndpoint {

    private static final String TAG = "DocumentV1alpha1";

    private final ReactiveRequestIdentity identity;

    private final Documents documents;

    // 注册文档生成路由，产出可下载的 Markdown 资产。
    @Override
    public RouterFunction<ServerResponse> endpoint() {
        return SpringdocRouteBuilder.route()
                .POST("/documents/-/generate", this::generate, builder -> builder
                        .operationId("generateDocument")
                        .description("Generate a markdown document with the routed chat model and save it as an asset.")
                        .tag(TAG)
                        .requestBody(requestBodyBuilder()
                                .required(true)
                                .content(contentBuilder()
                                        .mediaType(MediaType.APPLICATION_JSON_VALUE)
                                        .schema(schemaBuilder().implementation(DocumentGenerateRequest.class))))
                        .response(responseBuilder().implementation(DocumentGenerateResult.class)))
                .build();
    }

    private Mono<ServerResponse> generate(ServerRequest request) {
        return identity
                .resolve(request)
                .flatMap(owner -> request
                        .bodyToMono(DocumentGenerateRequest.class)
                        .switchIfEmpty(Mono.error(new ServerWebInputException("请求体不能为空。")))
                        .flatMap(body -> documents.generate(owner, body)))
                .flatMap(result -> ServerResponse.ok().bodyValue(result));
    }
}
