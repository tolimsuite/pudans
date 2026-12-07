package cn.tolim.pudans.core.creation.endpoint;

import static org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder;

import cn.tolim.pudans.contract.creation.VoiceProfile;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileCreateRequest;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileSystemCreateRequest;
import cn.tolim.pudans.contract.creation.dto.VoiceProfileUpdateRequest;
import cn.tolim.pudans.contract.creation.dto.VoicePreviewRequest;
import cn.tolim.pudans.contract.creation.dto.VoicePreviewView;
import cn.tolim.pudans.core.creation.content.Voices;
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
public class VoiceEndpoint implements CustomEndpoint {

    private static final String TAG = "CreationVoiceV1alpha1";

    private final Voices voices;

    private final ReactiveRequestIdentity identity;

    private final CreationAudit audits;

    // 音色路由区分用户自助与管理端两套入口。
    @Override
    public RouterFunction<ServerResponse> endpoint() {
        return SpringdocRouteBuilder.route()
                .GET("/voices/-/mine", this::mine, builder -> builder
                        .operationId("getMyVoices")
                        .description("List voices owned by the current identity and workspace.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("200").description("Voice page")))
                .GET("/voices/-/public", this::publicVoices, builder -> builder
                        .operationId("getPublicVoices")
                        .description("List active public voices available for reuse.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("200").description("Voice page")))
                .GET("/voices/-/all", this::all, builder -> builder
                        .operationId("listAllVoices")
                        .description("List all voices across the platform for administration.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("200").description("Voice page")))
                .GET("/voices/{name}/view", this::view, builder -> builder
                        .operationId("viewVoice")
                        .description("View a public active voice or a voice owned by the current identity.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(VoiceProfile.class)))
                .POST("/voices/{name}/preview", this::preview, builder -> builder
                        .operationId("previewVoice")
                        .description("Synthesize a short preview with an accessible active voice.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(VoicePreviewView.class)))
                .POST("/voices/-/create", this::create, builder -> builder
                        .operationId("createVoice")
                        .description("Clone or design a private voice through the configured provider.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("201").description("Created voice")))
                .PUT("/voices/{name}", this::update, builder -> builder
                        .operationId("updateVoice")
                        .description("Update the name and descriptive metadata of an owned active voice.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(VoiceProfile.class)))
                .PUT("/voices/{name}/manage", this::manageUpdate, builder -> builder
                        .operationId("updateManagedVoice")
                        .description("Update a voice across owners for platform administration.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(VoiceProfile.class)))
                .POST("/voices/{name}/archive", this::archive, builder -> builder
                        .operationId("archiveVoice")
                        .description("Archive an owned voice without deleting its record.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(VoiceProfile.class)))
                .POST("/voices/{name}/manage/archive", this::manageArchive, builder -> builder
                        .operationId("archiveManagedVoice")
                        .description("Archive any voice for platform administration.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(VoiceProfile.class)))
                .DELETE("/voices/{name}", this::delete, builder -> builder
                        .operationId("deleteVoice")
                        .description("Permanently delete an archived or disabled voice and its provider voice.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("204").description("Deleted voice")))
                .DELETE("/voices/{name}/manage", this::manageDelete, builder -> builder
                        .operationId("deleteManagedVoice")
                        .description("Permanently delete any non-system archived or disabled voice.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("204").description("Deleted voice")))
                .POST("/voices/-/create-system", this::createSystem, builder -> builder
                        .operationId("createSystemVoice")
                        .description("Register a verified provider voice as a system voice.")
                        .tag(TAG)
                        .response(responseBuilder().responseCode("201").description("Created system voice")))
                .POST("/voices/{name}/publish", this::publish, builder -> builder
                        .operationId("publishVoice")
                        .description("Publish an active voice for reuse.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(VoiceProfile.class)))
                .POST("/voices/{name}/disable", this::disable, builder -> builder
                        .operationId("disableVoice")
                        .description("Disable any voice for platform administration.")
                        .tag(TAG)
                        .response(responseBuilder().implementation(VoiceProfile.class)))
                .build();
    }

    // 我的音色包含各状态，按更新时间分页。
    private Mono<ServerResponse> mine(ServerRequest request) {
        return identity
                .resolve(request)
                .flatMap(owner -> voices.mine(
                        owner, query(request, "cursor"), integerQuery(request, "limit")))
                .flatMap(page -> ServerResponse.ok().bodyValue(page));
    }

    // 公开列表只返回启用且公开的音色。
    private Mono<ServerResponse> publicVoices(ServerRequest request) {
        return voices
                .publicVoices(query(request, "cursor"), integerQuery(request, "limit"))
                .flatMap(page -> ServerResponse.ok().bodyValue(page));
    }

    // 管理端列表不做归属过滤。
    private Mono<ServerResponse> all(ServerRequest request) {
        return voices
                .all(query(request, "cursor"), integerQuery(request, "limit"))
                .flatMap(page -> ServerResponse.ok().bodyValue(page));
    }

    // 公开音色脱敏后展示，私有音色要求本人空间。
    private Mono<ServerResponse> view(ServerRequest request) {
        var voiceId = uuidPath(request);
        return identity
                .resolve(request)
                .flatMap(owner -> voices.view(owner, voiceId))
                .flatMap(voice -> ServerResponse.ok().bodyValue(voice));
    }

    // 试听按需调用供应商，不落音色数据。
    private Mono<ServerResponse> preview(ServerRequest request) {
        var voiceId = uuidPath(request);
        return identity
                .resolve(request)
                .flatMap(owner -> request
                        .bodyToMono(VoicePreviewRequest.class)
                        .defaultIfEmpty(new VoicePreviewRequest(null, null))
                        .flatMap(body -> voices.preview(owner, voiceId, body)))
                .map(preview -> new VoicePreviewView(preview.url()))
                .flatMap(view -> ServerResponse.ok().bodyValue(view));
    }

    // 创建走供应商校验，成功后写审计并返回 201。
    private Mono<ServerResponse> create(ServerRequest request) {
        return identity.resolve(request).flatMap(owner -> request
                .bodyToMono(VoiceProfileCreateRequest.class)
                .switchIfEmpty(Mono.error(new ServerWebInputException("请求体不能为空。")))
                .flatMap(body -> voices.create(owner, body)
                        .flatMap(voice -> audits
                                .record(
                                        request,
                                        "CREATE_VOICE",
                                        "VoiceProfile",
                                        voice.id().toString(),
                                        snapshot(voice))
                                .thenReturn(voice))))
                .flatMap(voice -> ServerResponse.status(HttpStatus.CREATED).bodyValue(voice));
    }

    // 更新只允许本人音色，停用状态不可编辑。
    private Mono<ServerResponse> update(ServerRequest request) {
        var voiceId = uuidPath(request);
        return identity
                .resolve(request)
                .flatMap(owner -> request
                        .bodyToMono(VoiceProfileUpdateRequest.class)
                        .switchIfEmpty(Mono.error(new ServerWebInputException("请求体不能为空。")))
                        .flatMap(body -> voices.update(owner, voiceId, body)
                                .flatMap(voice -> audits
                                        .record(
                                                request,
                                                "UPDATE_VOICE",
                                                "VoiceProfile",
                                                voice.id().toString(),
                                                snapshot(voice))
                                        .thenReturn(voice))))
                .flatMap(voice -> ServerResponse.ok().bodyValue(voice));
    }

    // 归档是软删除并收回公开可见性。
    private Mono<ServerResponse> archive(ServerRequest request) {
        var voiceId = uuidPath(request);
        return identity
                .resolve(request)
                .flatMap(owner -> voices.archive(owner, voiceId))
                .flatMap(voice -> audits
                        .record(
                                request,
                                "ARCHIVE_VOICE",
                                "VoiceProfile",
                                voice.id().toString(),
                                snapshot(voice))
                        .thenReturn(voice))
                .flatMap(voice -> ServerResponse.ok().bodyValue(voice));
    }

    // 管理端更新跳过归属校验，但保留内容校验。
    private Mono<ServerResponse> manageUpdate(ServerRequest request) {
        var voiceId = uuidPath(request);
        return request
                .bodyToMono(VoiceProfileUpdateRequest.class)
                .switchIfEmpty(Mono.error(new ServerWebInputException("请求体不能为空。")))
                .flatMap(body -> voices.updateManaged(voiceId, body)
                        .flatMap(voice -> audits
                                .record(
                                        request,
                                        "UPDATE_MANAGED_VOICE",
                                        "VoiceProfile",
                                        voice.id().toString(),
                                        snapshot(voice))
                                .thenReturn(voice)))
                .flatMap(voice -> ServerResponse.ok().bodyValue(voice));
    }

    // 管理端归档复用停用逻辑。
    private Mono<ServerResponse> manageArchive(ServerRequest request) {
        var voiceId = uuidPath(request);
        return voices
                .archiveManaged(voiceId)
                .flatMap(voice -> audits
                        .record(
                                request,
                                "ARCHIVE_MANAGED_VOICE",
                                "VoiceProfile",
                                voice.id().toString(),
                                snapshot(voice))
                        .thenReturn(voice))
                .flatMap(voice -> ServerResponse.ok().bodyValue(voice));
    }

    private Mono<ServerResponse> delete(ServerRequest request) {
        var voiceId = uuidPath(request);
        return identity
                .resolve(request)
                .flatMap(owner -> voices.delete(owner, voiceId))
                .flatMap(voice -> audits
                        .record(
                                request,
                                "DELETE_VOICE",
                                "VoiceProfile",
                                voice.id().toString(),
                                snapshot(voice))
                        .thenReturn(voice))
                .flatMap(voice -> ServerResponse.noContent().build());
    }

    private Mono<ServerResponse> manageDelete(ServerRequest request) {
        var voiceId = uuidPath(request);
        return voices
                .deleteManaged(voiceId)
                .flatMap(voice -> audits
                        .record(
                                request,
                                "DELETE_MANAGED_VOICE",
                                "VoiceProfile",
                                voice.id().toString(),
                                snapshot(voice))
                        .thenReturn(voice))
                .flatMap(voice -> ServerResponse.noContent().build());
    }

    // 系统音色归属固定，供全租户共享。
    private Mono<ServerResponse> createSystem(ServerRequest request) {
        return request
                .bodyToMono(VoiceProfileSystemCreateRequest.class)
                .switchIfEmpty(Mono.error(new ServerWebInputException("请求体不能为空。")))
                .flatMap(voices::createSystem)
                .flatMap(voice -> audits
                        .record(
                                request,
                                "CREATE_SYSTEM_VOICE",
                                "VoiceProfile",
                                voice.id().toString(),
                                snapshot(voice))
                        .thenReturn(voice))
                .flatMap(voice -> ServerResponse.status(HttpStatus.CREATED).bodyValue(voice));
    }

    // 只有启用状态可以公开。
    private Mono<ServerResponse> publish(ServerRequest request) {
        var voiceId = uuidPath(request);
        return voices
                .publish(voiceId)
                .flatMap(voice -> audits
                        .record(
                                request,
                                "PUBLISH_VOICE",
                                "VoiceProfile",
                                voice.id().toString(),
                                snapshot(voice))
                        .thenReturn(voice))
                .flatMap(voice -> ServerResponse.ok().bodyValue(voice));
    }

    // 停用后不能再用于合成或公开。
    private Mono<ServerResponse> disable(ServerRequest request) {
        var voiceId = uuidPath(request);
        return voices
                .disable(voiceId)
                .flatMap(voice -> audits
                        .record(
                                request,
                                "DISABLE_VOICE",
                                "VoiceProfile",
                                voice.id().toString(),
                                snapshot(voice))
                        .thenReturn(voice))
                .flatMap(voice -> ServerResponse.ok().bodyValue(voice));
    }

    // 审计快照保留名称、类型、供应商与状态。
    private static Map<String, Object> snapshot(VoiceProfile voice) {
        var snapshot = new LinkedHashMap<String, Object>();
        snapshot.put("name", voice.name());
        snapshot.put("kind", voice.kind());
        snapshot.put("provider", voice.provider());
        snapshot.put("status", voice.status());
        snapshot.put("visibility", voice.visibility());
        return Map.copyOf(snapshot);
    }

    // 路径参数非法时按音色不存在处理。
    private static UUID uuidPath(ServerRequest request) {
        try {
            return UUID.fromString(request.pathVariable("name"));
        } catch (IllegalArgumentException error) {
            throw new ApiException(HttpStatus.NOT_FOUND, "voice-not-found", "音色不存在。");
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
                    HttpStatus.BAD_REQUEST, "voice-limit-invalid", "分页数量不是有效整数。");
        }
    }
}
