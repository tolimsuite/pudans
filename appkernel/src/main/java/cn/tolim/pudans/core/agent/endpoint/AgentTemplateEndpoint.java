package cn.tolim.pudans.core.agent.endpoint;

import static org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder;
import static org.springdoc.core.fn.builders.content.Builder.contentBuilder;
import static org.springdoc.core.fn.builders.requestbody.Builder.requestBodyBuilder;
import static org.springdoc.core.fn.builders.schema.Builder.schemaBuilder;

import cn.tolim.pudans.contract.agent.AgentTemplate;
import cn.tolim.pudans.contract.agent.dto.AgentTemplatePage;
import cn.tolim.pudans.contract.agent.dto.AgentTemplateReuseDraft;
import cn.tolim.pudans.contract.agent.dto.AgentTemplateWriteRequest;
import cn.tolim.pudans.core.agent.runtime.AgentSessions;
import cn.tolim.pudans.core.agent.runtime.AgentTemplateAudit;
import cn.tolim.pudans.core.agent.runtime.AgentTemplates;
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
public class AgentTemplateEndpoint implements CustomEndpoint {

    private static final String TAG = "AgentTemplateV1alpha1";

    private final AgentTemplates templates;

    private final AgentTemplateAudit audits;

    private final ReactiveRequestIdentity identity;

    // 注册模板创建、列表、详情、更新、归档和复用路由。
    @Override
    public RouterFunction<ServerResponse> endpoint() {
        return SpringdocRouteBuilder.route()
                .POST("/agenttemplates/-/create", this::create, builder -> builder
                        .operationId("createAgentTemplate")
                        .description("Create a free template owned by the current identity.")
                        .tag(TAG)
                        .requestBody(requestBodyBuilder()
                                .required(true)
                                .content(contentBuilder()
                                        .mediaType(MediaType.APPLICATION_JSON_VALUE)
                                        .schema(schemaBuilder().implementation(AgentTemplateWriteRequest.class))))
                        .response(responseBuilder().implementation(AgentTemplate.class)))
                .GET("/agenttemplates/-/mine", this::mine, builder -> builder
                        .operationId("listAgentTemplates")
                        .description("List active templates owned by the current identity.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(AgentTemplatePage.class)))
                .GET("/agenttemplates/{name}/view", this::view, builder -> builder
                        .operationId("getAgentTemplate")
                        .description("Get one template owned by the current identity.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(AgentTemplate.class)))
                .PUT("/agenttemplates/{name}/update", this::update, builder -> builder
                        .operationId("updateAgentTemplate")
                        .description("Update an owned template using its current version.")
                        .tag(TAG)
                        .requestBody(requestBodyBuilder()
                                .required(true)
                                .content(contentBuilder()
                                        .mediaType(MediaType.APPLICATION_JSON_VALUE)
                                        .schema(schemaBuilder().implementation(AgentTemplateWriteRequest.class))))
                        .response(responseBuilder().implementation(AgentTemplate.class)))
                .POST("/agenttemplates/{name}/archive", this::archive, builder -> builder
                        .operationId("archiveAgentTemplate")
                        .description("Archive an owned template without deleting its content.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(AgentTemplate.class)))
                .POST("/agenttemplates/{name}/reuse", this::reuse, builder -> builder
                        .operationId("reuseAgentTemplate")
                        .description("Build a free editable reuse draft.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(AgentTemplateReuseDraft.class)))
                .build();
    }

    // 创建当前身份下的免费模板。
    private Mono<ServerResponse> create(ServerRequest request) {
        return request.bodyToMono(AgentTemplateWriteRequest.class)
                .switchIfEmpty(Mono.error(new ServerWebInputException("请求体不能为空。")))
                .flatMap(body -> identity.resolve(request).flatMap(owner -> templates.create(owner, body)))
                .flatMap(template -> audits.created(request, template).thenReturn(template))
                .flatMap(template -> ServerResponse.status(HttpStatus.CREATED).bodyValue(template));
    }

    // 返回当前身份可见的活跃模板列表。
    private Mono<ServerResponse> mine(ServerRequest request) {
        var limit = limit(request);
        return identity
                .resolve(request)
                .flatMap(owner -> templates.list(owner, limit))
                .flatMap(page -> ServerResponse.ok().bodyValue(page));
    }

    // 读取单个模板详情。
    private Mono<ServerResponse> view(ServerRequest request) {
        var templateId = uuid(request.pathVariable("name"), "agent-template-id-invalid");
        return identity
                .resolve(request)
                .flatMap(owner -> templates.view(owner, templateId))
                .flatMap(template -> ServerResponse.ok().bodyValue(template));
    }

    // 更新模板并记录审计。
    private Mono<ServerResponse> update(ServerRequest request) {
        var templateId = uuid(request.pathVariable("name"), "agent-template-id-invalid");
        return request.bodyToMono(AgentTemplateWriteRequest.class)
                .switchIfEmpty(Mono.error(new ServerWebInputException("请求体不能为空。")))
                .flatMap(body -> identity.resolve(request)
                        .flatMap(owner -> templates.update(owner, templateId, body)))
                .flatMap(template -> audits.updated(request, template).thenReturn(template))
                .flatMap(template -> ServerResponse.ok().bodyValue(template));
    }

    // 归档模板并记录审计。
    private Mono<ServerResponse> archive(ServerRequest request) {
        var templateId = uuid(request.pathVariable("name"), "agent-template-id-invalid");
        return identity
                .resolve(request)
                .flatMap(owner -> templates.archive(owner, templateId))
                .flatMap(template -> audits.archived(request, template).thenReturn(template))
                .flatMap(template -> ServerResponse.ok().bodyValue(template));
    }

    // 复用模板只返回编辑草稿，不创建生成任务。
    private Mono<ServerResponse> reuse(ServerRequest request) {
        var templateId = uuid(request.pathVariable("name"), "agent-template-id-invalid");
        return identity
                .resolve(request)
                .flatMap(owner -> templates.reuse(owner, templateId))
                .flatMap(draft -> audits.reused(request, draft).thenReturn(draft))
                .flatMap(draft -> ServerResponse.ok().bodyValue(draft));
    }

    // 模板列表沿用会话域页大小规则，避免各接口上限不一致。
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
