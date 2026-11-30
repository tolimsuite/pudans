package cn.tolim.pudans.core.creation.endpoint;

import static org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder;

import cn.tolim.pudans.contract.creation.Subject;
import cn.tolim.pudans.contract.creation.dto.SubjectUpsertRequest;
import cn.tolim.pudans.core.creation.content.Subjects;
import cn.tolim.pudans.extension.contract.endpoint.CustomEndpoint;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.utils.ReactiveRequestIdentity;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springdoc.webflux.core.fn.SpringdocRouteBuilder;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.reactive.function.server.ServerResponse;
import org.springframework.web.server.ServerWebInputException;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class SubjectEndpoint implements CustomEndpoint {

    private static final String TAG = "CreationSubjectV1alpha1";

    private final Subjects subjects;

    private final ReactiveRequestIdentity identity;

    private final CreationAudit audits;

    // 主体路由覆盖我的、全部、详情与增改归档。
    @Override
    public RouterFunction<ServerResponse> endpoint() {
        return SpringdocRouteBuilder.route()
                .GET("/subjects/-/mine", this::mine, builder -> builder
                        .operationId("getMySubjects")
                        .description("List subjects owned by the current identity and workspace.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("200").description("Subject page")))
                .GET("/subjects/-/all", this::all, builder -> builder
                        .operationId("listAllSubjects")
                        .description("List all subjects across the platform for administration.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("200").description("Subject page")))
                .GET("/subjects/{name}/view", this::view, builder -> builder
                        .operationId("viewSubject")
                        .description("View a public active subject or a subject owned by the current identity.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(Subject.class)))
                .POST("/subjects/-/create", this::create, builder -> builder
                        .operationId("createSubject")
                        .description("Create a character, product, scene or style subject.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("201").description("Created subject")))
                .PUT("/subjects/{name}", this::update, builder -> builder
                        .operationId("updateSubject")
                        .description("Update an owned active subject.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(Subject.class)))
                .POST("/subjects/{name}/archive", this::archive, builder -> builder
                        .operationId("archiveSubject")
                        .description("Archive an owned subject without deleting its record.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(Subject.class)))
                .build();
    }

    // 我的主体按当前身份与空间分页。
    private Mono<ServerResponse> mine(ServerRequest request) {
        return identity
                .resolve(request)
                .flatMap(owner -> subjects.mine(
                        owner, query(request, "cursor"), integerQuery(request, "limit")))
                .flatMap(page -> ServerResponse.ok().bodyValue(page));
    }

    // 管理端列表不做归属过滤。
    private Mono<ServerResponse> all(ServerRequest request) {
        return subjects
                .all(query(request, "cursor"), integerQuery(request, "limit"))
                .flatMap(page -> ServerResponse.ok().bodyValue(page));
    }

    // 公开激活主体对所有人可见，其余要求本人空间。
    private Mono<ServerResponse> view(ServerRequest request) {
        var subjectId = uuidPath(request);
        return identity
                .resolve(request)
                .flatMap(owner -> subjects.view(owner, subjectId))
                .flatMap(subject -> ServerResponse.ok().bodyValue(subject));
    }

    // 创建后写审计并返回 201。
    private Mono<ServerResponse> create(ServerRequest request) {
        return identity.resolve(request).flatMap(owner -> request
                .bodyToMono(SubjectUpsertRequest.class)
                .switchIfEmpty(Mono.error(new ServerWebInputException("请求体不能为空。")))
                .flatMap(body -> subjects.create(owner, body)
                        .flatMap(subject -> audits
                                .record(
                                        request,
                                        "CREATE_SUBJECT",
                                        "Subject",
                                        subject.id().toString(),
                                        snapshot(subject))
                                .thenReturn(subject))))
                .flatMap(subject -> ServerResponse.status(HttpStatus.CREATED).bodyValue(subject));
    }

    // 更新只允许本人可编辑主体，快照记录新状态。
    private Mono<ServerResponse> update(ServerRequest request) {
        var subjectId = uuidPath(request);
        return identity
                .resolve(request)
                .flatMap(owner -> request
                        .bodyToMono(SubjectUpsertRequest.class)
                        .switchIfEmpty(Mono.error(new ServerWebInputException("请求体不能为空。")))
                        .flatMap(body -> subjects.update(owner, subjectId, body)
                                .flatMap(subject -> audits
                                        .record(
                                                request,
                                                "UPDATE_SUBJECT",
                                                "Subject",
                                                subject.id().toString(),
                                                snapshot(subject))
                                        .thenReturn(subject))))
                .flatMap(subject -> ServerResponse.ok().bodyValue(subject));
    }

    // 归档不删除记录，保留引用可追溯。
    private Mono<ServerResponse> archive(ServerRequest request) {
        var subjectId = uuidPath(request);
        return identity
                .resolve(request)
                .flatMap(owner -> subjects.archive(owner, subjectId))
                .flatMap(subject -> audits
                        .record(
                                request,
                                "ARCHIVE_SUBJECT",
                                "Subject",
                                subject.id().toString(),
                                snapshot(subject))
                        .thenReturn(subject))
                .flatMap(subject -> ServerResponse.ok().bodyValue(subject));
    }

    // 审计快照记录名称、类型、状态与可见性。
    private static Map<String, Object> snapshot(Subject subject) {
        var snapshot = new LinkedHashMap<String, Object>();
        snapshot.put("name", subject.name());
        snapshot.put("kind", subject.kind());
        snapshot.put("status", subject.status());
        snapshot.put("visibility", subject.visibility());
        return Map.copyOf(snapshot);
    }

    // 路径参数非法时按主体不存在处理。
    private static UUID uuidPath(ServerRequest request) {
        try {
            return UUID.fromString(request.pathVariable("name"));
        } catch (IllegalArgumentException error) {
            throw new ApiException(HttpStatus.NOT_FOUND, "subject-not-found", "主体不存在。");
        }
    }

    // 查询参数去空白，空串按未传处理。
    private static String query(ServerRequest request, String name) {
        var value = request.queryParam(name).orElse(null);
        return StringUtils.hasText(value) ? value.trim() : null;
    }

    // 分页数量必须是整数，非法值直接返回 400。
    private static Integer integerQuery(ServerRequest request, String name) {
        var raw = request.queryParam(name).orElse(null);
        if (!StringUtils.hasText(raw)) {
            return null;
        }
        try {
            return Integer.valueOf(raw.trim());
        } catch (NumberFormatException error) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, "subject-limit-invalid", "分页数量不是有效整数。");
        }
    }
}
