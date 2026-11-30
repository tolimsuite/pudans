package cn.tolim.pudans.core.agent.runtime;

import cn.tolim.pudans.contract.agent.AgentProject;
import cn.tolim.pudans.contract.agent.dto.AgentProjectCreateRequest;
import cn.tolim.pudans.contract.agent.dto.AgentProjectPage;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.agent.AgentProjectStore;
import cn.tolim.pudans.infra.r2dbc.creation.AssetRepository;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Service
@RequiredArgsConstructor
public class AgentProjects {

    private static final int NAME_LENGTH_LIMIT = 120;

    private static final int DESCRIPTION_LENGTH_LIMIT = 2000;

    private final AgentProjectStore projects;

    private final AssetRepository assets;

    private Clock clock = Clock.systemUTC();

    // 列出当前用户在工作区内的项目。
    public Mono<AgentProjectPage> list(RequestIdentity identity, int limit) {
        var pageSize = AgentSessions.normalizeLimit(limit);
        return projects
                .list(identity.ownerId(), identity.workspaceId(), pageSize)
                .collectList()
                .map(items -> new AgentProjectPage(items, pageSize));
    }

    // 按归属读取项目详情。
    public Mono<AgentProject> view(RequestIdentity identity, UUID projectId) {
        return require(identity, projectId);
    }

    // 创建归属于当前身份的新项目。
    public Mono<AgentProject> create(RequestIdentity identity, AgentProjectCreateRequest request) {
        return Mono.defer(() -> {
            var body = request == null ? new AgentProjectCreateRequest(null, null, null) : request;
            var name = normalizeName(body.name());
            var description = normalizeDescription(body.description());
            var assetIds = normalizeAssetIds(body.assetIds());
            return requireOwnedAssets(identity, assetIds).then(Mono.defer(() -> {
                var timestamp = now();
                var project = new AgentProject(
                        UUID.randomUUID(),
                        identity.ownerId(),
                        identity.workspaceId(),
                        name,
                        description,
                        assetIds,
                        "active",
                        timestamp.toInstant(),
                        timestamp.toInstant());
                return projects.insert(project);
            }));
        });
    }

    // 读取并校验项目归属。
    public Mono<AgentProject> require(RequestIdentity identity, UUID projectId) {
        return projects
                .findOwned(projectId, identity.ownerId(), identity.workspaceId())
                .switchIfEmpty(Mono.error(new ApiException(
                        HttpStatus.NOT_FOUND, "agent-project-not-found", "项目不存在。")));
    }

    // 名称必填并限长，避免异常输入破坏列表展示。
    private static String normalizeName(String name) {
        if (!StringUtils.hasText(name)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "agent-project-name-required", "项目名称不能为空。");
        }
        var trimmed = name.trim();
        if (trimmed.length() > NAME_LENGTH_LIMIT) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, "agent-project-name-too-long", "项目名称不能超过 120 个字符。");
        }
        return trimmed;
    }

    // 描述可选，空白值归一为空而不是空字符串。
    private static String normalizeDescription(String description) {
        if (!StringUtils.hasText(description)) {
            return null;
        }
        var trimmed = description.trim();
        if (trimmed.length() > DESCRIPTION_LENGTH_LIMIT) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, "agent-project-description-too-long", "项目描述不能超过 2000 个字符。");
        }
        return trimmed;
    }

    // 项目只引用当前身份可见资产，避免跨用户或跨工作区挂载。
    private Mono<Void> requireOwnedAssets(RequestIdentity identity, List<UUID> assetIds) {
        return Flux.fromIterable(assetIds)
                .concatMap(assetId -> assets
                        .findOwned(assetId, identity)
                        .switchIfEmpty(Mono.error(new ApiException(
                                HttpStatus.NOT_FOUND,
                                "agent-project-asset-not-found",
                                "项目资产不存在或无权访问。"))))
                .then();
    }

    // 资产列表可为空，但不接受空标识。
    private static List<UUID> normalizeAssetIds(List<UUID> assetIds) {
        if (assetIds == null || assetIds.isEmpty()) {
            return List.of();
        }
        if (assetIds.stream().anyMatch(Objects::isNull)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, "agent-project-asset-id-required", "项目资产标识不能为空。");
        }
        return List.copyOf(assetIds);
    }

    // 统一使用注入时钟，便于测试断言创建时间。
    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    // 测试注入固定时钟。
    void setClock(Clock clock) {
        this.clock = clock;
    }
}
