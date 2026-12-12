package cn.tolim.pudans.core.ai.endpoint;

import static org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder;
import static org.springdoc.core.fn.builders.parameter.Builder.parameterBuilder;

import cn.tolim.pudans.contract.ai.dto.AiChatCatalog;
import cn.tolim.pudans.contract.ai.dto.AiCreationCatalog;
import cn.tolim.pudans.contract.ai.dto.AiMemoryCatalog;
import cn.tolim.pudans.contract.ai.dto.AiModelCapability;
import cn.tolim.pudans.contract.ai.dto.AiModelCatalogItem;
import cn.tolim.pudans.contract.ai.dto.AiSandboxCatalog;
import cn.tolim.pudans.contract.ai.dto.AiSkillDescriptor;
import cn.tolim.pudans.contract.ai.dto.AiToolDescriptor;
import cn.tolim.pudans.contract.ai.dto.AiUnderstandingCatalog;
import cn.tolim.pudans.contract.creation.GenerationTask;
import cn.tolim.pudans.core.ai.AiSupport;
import cn.tolim.pudans.core.ai.catalog.AiCatalogs;
import cn.tolim.pudans.core.ai.catalog.AiCreationCatalogCache;
import cn.tolim.pudans.extension.contract.endpoint.CustomEndpoint;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.utils.ReactiveRequestIdentity;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import lombok.RequiredArgsConstructor;
import org.springdoc.webflux.core.fn.SpringdocRouteBuilder;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.reactive.function.server.ServerResponse;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class AiCatalogEndpoint implements CustomEndpoint {

    private static final String TAG = "AiCatalogV1alpha1";

    private final AiCatalogs catalogs;

    private final AiCreationCatalogCache creationCatalogCache;

    private final ReactiveRequestIdentity identity;

    // 注册模型、创作、对话、工具、技能、理解、记忆和沙箱目录。
    @Override
    public RouterFunction<ServerResponse> endpoint() {
        return SpringdocRouteBuilder.route()
                .GET("/catalogs/-/capabilities", this::capability, builder -> builder.operationId("getAiModelCapability")
                        .description("Get one active model's parameter matrix, media limits and pricing unit.")
                        .tag(TAG)
                        .parameter(parameterBuilder()
                                .in(ParameterIn.QUERY)
                                .name("model")
                                .required(true)
                                .description("Model logical name, model key or unambiguous display name.")
                                .implementation(String.class))
                        .response(responseBuilder().implementation(AiModelCapability.class)))
                .GET("/catalogs/-/models", this::models, builder -> builder.operationId("listAiCatalogModels")
                        .description("List active models with an enabled channel on the platform.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("200").description("Available models")))
                .GET("/catalogs/-/creation", this::creation, builder -> builder.operationId("getAiCreationCatalog")
                        .description("Get creation media modes, operations and model parameter schemas.")
                        .tag(TAG)
                        .parameter(parameterBuilder()
                                .in(ParameterIn.QUERY)
                                .name("mode")
                                .required(false)
                                .description("Optional generation operation code; omit to return "
                                        + "the complete creation catalog in one response.")
                                .implementation(String.class))
                        .response(responseBuilder().implementation(AiCreationCatalog.class)))
                .GET("/catalogs/-/chat", this::chat, builder -> builder.operationId("getAiChatCatalog")
                        .description("Get chat modes, reasoning levels, available models and tools.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(AiChatCatalog.class)))
                .GET("/catalogs/-/tools", this::tools, builder -> builder.operationId("listAiCatalogTools")
                        .description("List tools registered by the running capability registry.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("200").description("Available tools")))
                .GET("/catalogs/-/skills", this::skills, builder -> builder.operationId("listAiCatalogSkills")
                        .description("List skills registered by the running capability registry.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("200").description("Available skills")))
                .GET("/catalogs/-/understanding", this::understanding, builder -> builder.operationId("getAiUnderstandingCatalog")
                        .description("Get dynamic understanding dimensions.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(AiUnderstandingCatalog.class)))
                .GET("/catalogs/-/memory", this::memory, builder -> builder.operationId("getAiMemoryCatalog")
                        .description("Get dynamic memory types and layers.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(AiMemoryCatalog.class)))
                .GET("/catalogs/-/sandbox", this::sandbox, builder -> builder.operationId("getAiSandboxCatalog")
                        .description("Get dynamic sandbox providers, templates and resource profiles.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(AiSandboxCatalog.class)))
                .build();
    }

    private Mono<ServerResponse> models(ServerRequest request) {
        return workspace(request)
                .flatMap(ignored -> ServerResponse.ok().body(catalogs.models(), AiModelCatalogItem.class));
    }
    // 单模型能力按需查询，避免把全量目录塞进一次响应。
    private Mono<ServerResponse> capability(ServerRequest request) {
        var model = AiSupport.requiredText(
                request.queryParam("model").orElse(null),
                "ai-model-reference-required",
                "必须指定模型标识。");
        return workspace(request)
                .flatMap(ignored -> catalogs.capability(model))
                .flatMap(result -> ServerResponse.ok().bodyValue(result));
    }

    private Mono<ServerResponse> creation(ServerRequest request) {
        var mode = mode(request);
        return identity
                .resolve(request)
                .flatMap(owner -> creationCatalogCache
                        .get(
                                owner.workspaceId(),
                                mode,
                                () -> mode == null
                                        ? catalogs.creationAll(owner.workspaceId())
                                        : catalogs.creation(mode, owner.workspaceId()))
                        .flatMap(cached -> response(request, cached)));
    }

    private static Mono<ServerResponse> response(
            ServerRequest request, AiCreationCatalogCache.CachedCatalog cached) {
        var etag = cached.etag();
        if (AiCreationCatalogCache.matches(request.headers().firstHeader(HttpHeaders.IF_NONE_MATCH), etag)) {
            return ServerResponse.status(HttpStatus.NOT_MODIFIED)
                    .eTag(etag)
                    .header(HttpHeaders.CACHE_CONTROL, "private, max-age=60")
                    .build();
        }
        return ServerResponse.ok()
                .eTag(etag)
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=60")
                .bodyValue(cached.catalog());
    }

    private static GenerationTask.Operation mode(ServerRequest request) {
        var query = request.queryParam("mode");
        if (query.isEmpty()) {
            return null;
        }
        var value = AiSupport.requiredText(
                query.get(),
                "generation-mode-required",
                "必须指定生成模式。");
        try {
            return GenerationTask.Operation.fromCode(value);
        } catch (IllegalArgumentException error) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "generation-mode-invalid",
                    "生成模式不在支持范围内。");
        }
    }

    private Mono<ServerResponse> chat(ServerRequest request) {
        return workspace(request)
                .flatMap(catalogs::chat)
                .flatMap(result -> ServerResponse.ok().bodyValue(result));
    }

    private Mono<ServerResponse> tools(ServerRequest request) {
        return workspace(request).flatMap(ignored -> ServerResponse.ok()
                .body(catalogs.tools(), AiToolDescriptor.class));
    }

    private Mono<ServerResponse> skills(ServerRequest request) {
        return workspace(request).flatMap(ignored -> ServerResponse.ok()
                .body(catalogs.skills(), AiSkillDescriptor.class));
    }

    private Mono<ServerResponse> understanding(ServerRequest request) {
        return workspace(request)
                .flatMap(ignored -> catalogs.understanding())
                .flatMap(result -> ServerResponse.ok().bodyValue(result));
    }

    private Mono<ServerResponse> memory(ServerRequest request) {
        return workspace(request)
                .flatMap(ignored -> catalogs.memory())
                .flatMap(result -> ServerResponse.ok().bodyValue(result));
    }

    private Mono<ServerResponse> sandbox(ServerRequest request) {
        return workspace(request)
                .flatMap(ignored -> catalogs.sandbox())
                .flatMap(result -> ServerResponse.ok().bodyValue(result));
    }

    private Mono<String> workspace(ServerRequest request) {
        return identity.resolve(request).map(owner -> owner.workspaceId());
    }
}
