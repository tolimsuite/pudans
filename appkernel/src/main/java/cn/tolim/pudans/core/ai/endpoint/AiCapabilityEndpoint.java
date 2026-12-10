package cn.tolim.pudans.core.ai.endpoint;

import static org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder;
import static org.springdoc.core.fn.builders.content.Builder.contentBuilder;
import static org.springdoc.core.fn.builders.requestbody.Builder.requestBodyBuilder;
import static org.springdoc.core.fn.builders.schema.Builder.schemaBuilder;

import cn.tolim.pudans.contract.ai.dto.AiCapabilityDescriptor;
import cn.tolim.pudans.contract.ai.dto.AiCapabilityModelItem;
import cn.tolim.pudans.contract.ai.dto.AiCapabilityStatusRequest;
import cn.tolim.pudans.contract.ai.dto.AiOfficialModelItem;
import cn.tolim.pudans.core.ai.catalog.AiCapabilities;
import cn.tolim.pudans.core.ai.catalog.AiOfficialModelDirectory;
import cn.tolim.pudans.extension.contract.endpoint.CustomEndpoint;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.utils.ReactiveRequestIdentity;
import lombok.RequiredArgsConstructor;
import org.springdoc.webflux.core.fn.SpringdocRouteBuilder;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.reactive.function.server.ServerResponse;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class AiCapabilityEndpoint implements CustomEndpoint {

    private static final String TAG = "AiCapabilityV1alpha1";

    private final AiCapabilities capabilities;

    private final AiOfficialModelDirectory officialModels;

    private final ReactiveRequestIdentity identity;

    @Override
    public RouterFunction<ServerResponse> endpoint() {
        return SpringdocRouteBuilder.route()
                .GET("/capabilities", this::list, builder -> builder.operationId("listAiCapabilities")
                        .description("List platform capabilities derived from available models and runtime tools.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("200").implementationArray(AiCapabilityDescriptor.class)))
                .GET("/capabilities/-/official-matrix", this::matrix, builder -> builder
                        .operationId("listAiOfficialModelMatrix")
                        .description("List the official model matrix by capability, provider and upstream model key.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("200").implementationArray(AiOfficialModelItem.class)))
                .GET("/capabilities/{key}/models", this::models, builder -> builder.operationId("listAiCapabilityModels")
                        .description("List the official models that provide a capability.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("200").implementationArray(AiCapabilityModelItem.class)))
                .PUT("/capabilities/{key}/status", this::updateStatus, builder -> builder.operationId("updateAiCapabilityStatus")
                        .description("Enable or disable a platform capability for every workspace.")
                        .tag(TAG)
                        .requestBody(requestBodyBuilder()
                                .required(true)
                                .content(contentBuilder()
                                        .mediaType(MediaType.APPLICATION_JSON_VALUE)
                                        .schema(schemaBuilder()
                                                .implementation(AiCapabilityStatusRequest.class))))
                        .response(responseBuilder().implementation(AiCapabilityDescriptor.class)))
                .build();
    }

    private Mono<ServerResponse> list(ServerRequest request) {
        return identity
                .resolve(request)
                .flatMap(ignored -> ServerResponse.ok()
                        .body(capabilities.list(), AiCapabilityDescriptor.class));
    }

    private Mono<ServerResponse> matrix(ServerRequest request) {
        return identity
                .resolve(request)
                .flatMap(ignored -> ServerResponse.ok().bodyValue(officialModels.items()));
    }

    private Mono<ServerResponse> models(ServerRequest request) {
        return identity
                .resolve(request)
                .then(capabilities.models(request.pathVariable("key")).collectList())
                .flatMap(items -> ServerResponse.ok().bodyValue(items));
    }

    private Mono<ServerResponse> updateStatus(ServerRequest request) {
        var key = request.pathVariable("key");
        return identity
                .resolve(request)
                .then(request.bodyToMono(AiCapabilityStatusRequest.class)
                        .switchIfEmpty(Mono.error(new ApiException(
                                HttpStatus.BAD_REQUEST,
                                "ai-capability-body-required",
                                "请求体不能为空。"))))
                .flatMap(body -> capabilities.update(key, body))
                .flatMap(result -> ServerResponse.ok().bodyValue(result));
    }
}
