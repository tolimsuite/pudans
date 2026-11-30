package cn.tolim.pudans.core.agent.endpoint;

import static org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder;
import static org.springdoc.core.fn.builders.content.Builder.contentBuilder;
import static org.springdoc.core.fn.builders.requestbody.Builder.requestBodyBuilder;
import static org.springdoc.core.fn.builders.schema.Builder.schemaBuilder;

import cn.tolim.pudans.contract.agent.AgentProject;
import cn.tolim.pudans.contract.agent.dto.AgentProjectCreateRequest;
import cn.tolim.pudans.contract.agent.dto.AgentProjectPage;
import cn.tolim.pudans.core.agent.runtime.AgentProjectAudit;
import cn.tolim.pudans.core.agent.runtime.AgentProjects;
import cn.tolim.pudans.core.agent.runtime.AgentSessions;
import cn.tolim.pudans.extension.contract.endpoint.CustomEndpoint;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.utils.ReactiveRequestIdentity;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springdoc.webflux.core.fn.SpringdocRouteBuilder;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.reactive.function.server.ServerResponse;
import org.springframework.web.server.ServerWebInputException;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class AgentProjectEndpoint implements CustomEndpoint {

    private static final String TAG = "AgentProjectV1alpha1";

    private final AgentProjects projects;

    private final AgentProjectAudit audits;

    private final ReactiveRequestIdentity identity;

    // 注册项目创建、列表和详情路由。
    @Override
    public RouterFunction<ServerResponse> endpoint() {
        return SpringdocRouteBuilder.route()
                .POST("/agentprojects/-/create", this::create, builder -> builder.operationId("createAgentProject")
                        .description("Create a project for the current owner and workspace.")
                        .tag(TAG)
                        .requestBody(requestBodyBuilder()
                                .required(true)
                                .content(contentBuilder()
                                        .mediaType(MediaType.APPLICATION_JSON_VALUE)
                                        .schema(schemaBuilder().implementation(AgentProjectCreateRequest.class))))
                        .response(responseBuilder().implementation(AgentProject.class)))
                .GET("/agentprojects/-/mine", this::mine, builder -> builder.operationId("listAgentProjects")
                        .description("List projects owned by the current user.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(AgentProjectPage.class)))
                .GET("/agentprojects/{name}/view", this::view, builder -> builder.operationId("getAgentProject")
                        .description("Get one project owned by the current user.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(AgentProject.class)))
                .build();
    }

    // 创建当前身份下的新项目。
    private Mono<ServerResponse> create(ServerRequest request) {
        return request.bodyToMono(AgentProjectCreateRequest.class)
                .switchIfEmpty(Mono.error(new ServerWebInputException("请求体不能为空。")))
                .flatMap(body -> identity.resolve(request).flatMap(owner -> projects.create(owner, body)))
                .flatMap(project -> audits.created(request, project).thenReturn(project))
                .flatMap(project -> ServerResponse.status(HttpStatus.CREATED).bodyValue(project));
    }

    // 返回当前身份可见的项目列表。
    private Mono<ServerResponse> mine(ServerRequest request) {
        return identity
                .resolve(request)
                .flatMap(owner -> projects.list(owner, limit(request)))
                .flatMap(page -> ServerResponse.ok().bodyValue(page));
    }

    // 读取单个项目详情。
    private Mono<ServerResponse> view(ServerRequest request) {
        var projectId = uuid(request.pathVariable("name"), "agent-project-id-invalid");
        return identity
                .resolve(request)
                .flatMap(owner -> projects.view(owner, projectId))
                .flatMap(project -> ServerResponse.ok().bodyValue(project));
    }

    // 项目列表沿用会话域页大小规则，避免各接口上限不一致。
    private static int limit(ServerRequest request) {
        var raw = request.queryParam("limit").orElse(null);
        if (raw == null || raw.isBlank()) {
            return AgentSessions.normalizeLimit(0);
        }
        try {
            return AgentSessions.normalizeLimit(Integer.parseInt(raw));
        } catch (NumberFormatException error) {
            throw new ServerWebInputException("查询参数 'limit' 必须是整数。");
        }
    }

    // 路径变量不是 UUID 时返回指定错误码，不进入领域层。
    private static UUID uuid(String value, String code) {
        try {
            return UUID.fromString(value);
        } catch (IllegalArgumentException error) {
            throw new ApiException(HttpStatus.BAD_REQUEST, code, "资源标识不是有效 UUID。");
        }
    }
}
