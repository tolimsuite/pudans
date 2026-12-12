package cn.tolim.pudans.core.storage.endpoint;

import static org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder;
import static org.springdoc.core.fn.builders.content.Builder.contentBuilder;
import static org.springdoc.core.fn.builders.requestbody.Builder.requestBodyBuilder;
import static org.springdoc.core.fn.builders.schema.Builder.schemaBuilder;

import cn.tolim.pudans.contract.storage.dto.StorageDownloadUrl;
import cn.tolim.pudans.contract.storage.dto.StorageDownloadUrlsRequest;
import cn.tolim.pudans.contract.storage.dto.StorageDownloadUrlsResult;
import java.util.LinkedHashSet;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springdoc.webflux.core.fn.SpringdocRouteBuilder;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.ReactiveSecurityContextHolder;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.reactive.function.server.ServerResponse;
import org.springframework.web.server.ServerWebInputException;
import cn.tolim.pudans.extension.contract.endpoint.CustomEndpoint;
import cn.tolim.pudans.contract.storage.StorageFile;
import cn.tolim.pudans.core.rbac.BuiltinEntities;
import cn.tolim.pudans.core.storage.StorageTransfer;
import cn.tolim.pudans.core.storage.download.DownloadUrl;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.security.authorization.AuthorityUtils;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Component
@RequiredArgsConstructor
public class StorageFileEndpoint implements CustomEndpoint {

    private static final int DOWNLOAD_URL_BATCH_LIMIT = 100;

    private static final int DOWNLOAD_URL_BATCH_CONCURRENCY = 8;

    private final StorageTransfer storageTransfer;

    // 注册回收站、恢复、彻底删除与下载地址路由。
    @Override
    public RouterFunction<ServerResponse> endpoint() {
        var tag = "StorageFileV1alpha1";
        return SpringdocRouteBuilder.route()
                .POST("/storagefiles/{name}/trash", this::trash, builder -> builder.operationId("trashStorageFile")
                        .description("Move a storage file to the recycle bin.")
                        .tag(tag)
                        .response(responseBuilder().implementation(StorageFile.class)))
                .POST("/storagefiles/{name}/restore", this::restore, builder -> builder.operationId("restoreStorageFile")
                        .description("Restore a storage file from the recycle bin.")
                        .tag(tag)
                        .response(responseBuilder().implementation(StorageFile.class)))
                .DELETE("/storagefiles/{name}/purge", this::purge, builder -> builder.operationId("purgeStorageFile")
                        .description("Permanently delete a storage file and its object.")
                        .tag(tag)
                        .response(responseBuilder().responseCode("204").description("File purged")))
                .POST("/storagefiles/{name}/download-url", this::downloadUrl, builder -> builder.operationId("createStorageFileDownloadUrl")
                        .description("Create a short-lived download URL for a storage file.")
                        .tag(tag)
                        .response(responseBuilder().implementation(DownloadUrl.class)))
                .POST("/storagefiles/-/download-urls", this::downloadUrls, builder -> builder
                        .operationId("createStorageFileDownloadUrls")
                        .description("Create short-lived download URLs for up to 100 owned storage files.")
                        .tag(tag)
                        .requestBody(requestBodyBuilder()
                                .required(true)
                                .content(contentBuilder()
                                        .mediaType(MediaType.APPLICATION_JSON_VALUE)
                                        .schema(schemaBuilder().implementation(StorageDownloadUrlsRequest.class))))
                        .response(responseBuilder().implementation(StorageDownloadUrlsResult.class)))
                .build();
    }

    // 将指定文件移入回收站并返回最新记录。
    private Mono<ServerResponse> trash(ServerRequest request) {
        return storageTransfer
                .trash(request.pathVariable("name"))
                .flatMap(file -> ServerResponse.ok().bodyValue(file));
    }

    // 将回收站文件恢复为可读并返回最新记录。
    private Mono<ServerResponse> restore(ServerRequest request) {
        return storageTransfer
                .restore(request.pathVariable("name"))
                .flatMap(file -> ServerResponse.ok().bodyValue(file));
    }

    // 彻底删除文件及其存储对象。
    private Mono<ServerResponse> purge(ServerRequest request) {
        return storageTransfer
                .purge(request.pathVariable("name"))
                .then(ServerResponse.status(HttpStatus.NO_CONTENT).build());
    }

    // 生成文件的短期下载地址。
    private Mono<ServerResponse> downloadUrl(ServerRequest request) {
        var name = request.pathVariable("name");
        return currentAuthentication()
                .flatMap(authentication -> accessibleDownloadUrl(name, authentication))
                .flatMap(url -> ServerResponse.ok().bodyValue(url));
    }

    // 批量地址只返回当前账号可访问的文件，缺失与无权文件不进入响应。
    private Mono<ServerResponse> downloadUrls(ServerRequest request) {
        return currentAuthentication()
                .flatMap(authentication -> request
                        .bodyToMono(StorageDownloadUrlsRequest.class)
                        .switchIfEmpty(Mono.error(new ServerWebInputException("请求体不能为空。")))
                        .flatMap(body -> Flux.fromIterable(fileIds(body))
                                .flatMapSequential(
                                        fileId -> accessibleDownloadUrl(fileId, authentication)
                                                .map(url -> Map.entry(
                                                        fileId,
                                                        new StorageDownloadUrl(url.url(), url.expiresAt())))
                                                .onErrorResume(
                                                        ApiException.class,
                                                        error -> isUnavailableFile(error)
                                                                ? Mono.empty()
                                                                : Mono.error(error)),
                                        DOWNLOAD_URL_BATCH_CONCURRENCY)
                                .collectMap(Map.Entry::getKey, Map.Entry::getValue)
                                .map(StorageDownloadUrlsResult::new)))
                .flatMap(result -> ServerResponse.ok().bodyValue(result));
    }

    private Mono<DownloadUrl> accessibleDownloadUrl(String fileId, Authentication authentication) {
        return storageTransfer
                .getFile(fileId)
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.NOT_FOUND, "storage-file-not-found", "存储文件不存在。")))
                .flatMap(file -> canAccess(file, authentication)
                        ? storageTransfer.downloadUrl(fileId, null)
                        : Mono.error(new ApiException(
                                HttpStatus.FORBIDDEN, "storage-file-forbidden", "无权访问该文件。")));
    }

    // 去重后统一校验空列表与批量上限。
    private static LinkedHashSet<String> fileIds(StorageDownloadUrlsRequest body) {
        var values = new LinkedHashSet<String>();
        if (body != null && body.fileIds() != null) {
            body.fileIds().stream()
                    .filter(StringUtils::hasText)
                    .map(String::trim)
                    .forEach(values::add);
        }
        if (values.isEmpty()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "storage-download-urls-required",
                    "必须指定文件标识。");
        }
        if (values.size() > DOWNLOAD_URL_BATCH_LIMIT) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "storage-download-urls-too-many",
                    "一次最多查询 100 个文件。");
        }
        return values;
    }

    private static boolean isUnavailableFile(ApiException error) {
        return error.getStatusCode().value() == HttpStatus.NOT_FOUND.value()
                || error.getStatusCode().value() == HttpStatus.FORBIDDEN.value();
    }

    private static Mono<Authentication> currentAuthentication() {
        return ReactiveSecurityContextHolder.getContext()
                .mapNotNull(SecurityContext::getAuthentication)
                .filter(Authentication::isAuthenticated)
                .filter(authentication -> !(authentication instanceof AnonymousAuthenticationToken))
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.UNAUTHORIZED, "storage-owner-required", "需要身份认证。")));
    }

    private static boolean canAccess(StorageFile file, Authentication authentication) {
        var roles = AuthorityUtils.authoritiesToRoles(authentication.getAuthorities());
        return authentication.getName().equals(file.getSpec().getOwner())
                || roles.contains(AuthorityUtils.SUPER_ROLE_NAME)
                || roles.contains(BuiltinEntities.SYSTEM_ADMIN_ROLE);
    }
}
