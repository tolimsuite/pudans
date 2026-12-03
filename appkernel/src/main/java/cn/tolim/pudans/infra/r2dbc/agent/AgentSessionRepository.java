package cn.tolim.pudans.infra.r2dbc.agent;

import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.r2dbc.repository.Query;
import org.springframework.data.repository.reactive.ReactiveCrudRepository;
import org.springframework.stereotype.Repository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Repository
public interface AgentSessionRepository extends ReactiveCrudRepository<AgentSessionEntity, UUID> {

    // 置顶会话始终排在普通会话之前，软删除记录不进入列表。
    @Query("""
            SELECT * FROM agent_sessions
            WHERE owner_id = :ownerId
              AND workspace_id = :workspaceId
              AND status <> 'deleted'
            ORDER BY pinned_at DESC NULLS LAST, updated_at DESC
            """)
    Flux<AgentSessionEntity> findVisibleByOwnerIdAndWorkspaceId(
            String ownerId, String workspaceId, Pageable pageable);

    @Query("""
            SELECT * FROM agent_sessions
            WHERE status <> 'deleted'
            ORDER BY pinned_at DESC NULLS LAST, updated_at DESC
            """)
    Flux<AgentSessionEntity> findAllVisible(Pageable pageable);

    Mono<Long> countByOwnerIdAndWorkspaceIdAndStatusNot(String ownerId, String workspaceId, String status);

    Mono<Long> countByOwnerIdAndWorkspaceIdAndStatus(String ownerId, String workspaceId, String status);

    Mono<Long> countByStatusNot(String status);

    Mono<Long> countByStatus(String status);

    Mono<AgentSessionEntity> findByIdAndOwnerIdAndWorkspaceIdAndStatusNot(
            UUID id, String ownerId, String workspaceId, String status);

    // 兼容其他领域读取会话，同时排除已软删除记录。
    default Mono<AgentSessionEntity> findByIdAndOwnerIdAndWorkspaceId(
            UUID id, String ownerId, String workspaceId) {
        return findByIdAndOwnerIdAndWorkspaceIdAndStatusNot(id, ownerId, workspaceId, "deleted");
    }

    Mono<AgentSessionEntity> findFirstByOwnerIdAndWorkspaceIdAndStatusNotOrderByLastMessageAtDesc(
            String ownerId, String workspaceId, String status);

    Mono<AgentSessionEntity> findFirstByStatusNotOrderByLastMessageAtDesc(String status);
}
