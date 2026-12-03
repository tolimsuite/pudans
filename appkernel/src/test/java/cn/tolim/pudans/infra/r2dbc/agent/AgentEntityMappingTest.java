package cn.tolim.pudans.infra.r2dbc.agent;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.data.relational.core.mapping.Column;

class AgentEntityMappingTest {

    @Test
    void mapsJsonFieldsToJsonbColumns() throws NoSuchFieldException {
        assertColumn(AgentMessageEntity.class, "contentJson", "content_jsonb");
        assertColumn(AgentMessageEntity.class, "assetIdsJson", "asset_ids_jsonb");
        assertColumn(AgentMessageEntity.class, "toolCallsJson", "tool_calls_jsonb");
        assertColumn(AgentMessageEntity.class, "usageJson", "usage_jsonb");
        assertColumn(AgentRunEntity.class, "toolIdsJson", "tool_ids_jsonb");
        assertColumn(AgentApprovalEntity.class, "requestJson", "request_jsonb");
        assertColumn(AgentApprovalEntity.class, "decisionJson", "decision_jsonb");
    }

    private static void assertColumn(Class<?> type, String fieldName, String columnName) throws NoSuchFieldException {
        var column = type.getDeclaredField(fieldName).getAnnotation(Column.class);

        assertThat(column).isNotNull();
        assertThat(column.value()).isEqualTo(columnName);
    }
}
