package cn.tolim.pudans.infra.r2dbc.agent;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

class AgentSchemaSqlTest {

    @Test
    void bootstrapsProjectAssetsAndSessionProjectIdempotently() throws IOException {
        var sql = schema();

        assertThat(sql).contains("asset_ids_jsonb JSONB NOT NULL DEFAULT '[]'::jsonb");
        assertThat(sql).contains(
                "ALTER TABLE agent_projects ADD COLUMN IF NOT EXISTS asset_ids_jsonb JSONB NOT NULL DEFAULT '[]'::jsonb");
        assertThat(sql).contains("project_id UUID");
        assertThat(sql).contains("ALTER TABLE agent_sessions ADD COLUMN IF NOT EXISTS project_id UUID");
        assertThat(sql).contains("CREATE INDEX IF NOT EXISTS idx_agent_sessions_project");
        assertThat(sql).contains("pinned_at TIMESTAMPTZ");
        assertThat(sql).contains("ALTER TABLE agent_sessions ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ");
        assertThat(sql).contains("CREATE INDEX IF NOT EXISTS idx_agent_sessions_owner_workspace_pinned");
    }

    private static String schema() throws IOException {
        try (var stream = AgentSchemaSqlTest.class.getResourceAsStream("/schema-postgresql.sql")) {
            assertThat(stream).isNotNull();
            return new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
