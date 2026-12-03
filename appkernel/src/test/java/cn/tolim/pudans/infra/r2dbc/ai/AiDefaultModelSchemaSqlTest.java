package cn.tolim.pudans.infra.r2dbc.ai;

import static org.assertj.core.api.Assertions.assertThat;

import cn.tolim.pudans.core.ai.AiSupport;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class AiDefaultModelSchemaSqlTest {

    @Test
    void acceptsEverySupportedDefaultModelCapability() throws IOException {
        var matcher = Pattern.compile(
                        "ADD CONSTRAINT ai_default_models_capability_check\\s+CHECK \\(capability IN \\((.*?)\\)\\)",
                        Pattern.DOTALL)
                .matcher(schema());

        assertThat(matcher.find()).isTrue();
        var declared = Pattern.compile("'([^']+)'")
                .matcher(matcher.group(1))
                .results()
                .map(result -> result.group(1))
                .collect(Collectors.toSet());

        assertThat(declared).containsExactlyInAnyOrderElementsOf(AiSupport.CAPABILITIES);
    }

    private static String schema() throws IOException {
        try (var stream = AiDefaultModelSchemaSqlTest.class.getResourceAsStream("/schema-postgresql.sql")) {
            assertThat(stream).isNotNull();
            return new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
