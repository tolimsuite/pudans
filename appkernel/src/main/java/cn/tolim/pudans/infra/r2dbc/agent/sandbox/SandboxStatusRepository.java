package cn.tolim.pudans.infra.r2dbc.agent.sandbox;

import cn.tolim.pudans.contract.agent.Sandbox;
import lombok.RequiredArgsConstructor;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.stereotype.Repository;
import reactor.core.publisher.Flux;

@Repository
@RequiredArgsConstructor
public class SandboxStatusRepository {

    private static final String COUNT_BY_STATUS = """
            SELECT status, COUNT(*) AS total
              FROM sandbox_sessions
             GROUP BY status
            """;

    private final DatabaseClient databaseClient;

    // 按状态汇总全部沙箱实例，包含终态与历史记录。
    public Flux<StatusTotal> countByStatus() {
        return databaseClient
                .sql(COUNT_BY_STATUS)
                .map((row, metadata) -> new StatusTotal(
                        Sandbox.Status.fromCode(row.get("status", String.class)),
                        row.get("total", Long.class)))
                .all();
    }

    public record StatusTotal(Sandbox.Status status, long total) {}
}
