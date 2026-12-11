package cn.tolim.pudans.core.agent.runtime;

import static org.assertj.core.api.Assertions.assertThat;

import cn.tolim.pudans.core.agent.tool.GenerateMediaTool;
import cn.tolim.pudans.core.agent.tool.WebSearchGateway;
import cn.tolim.pudans.core.agent.tool.WebTools;
import cn.tolim.pudans.infra.properties.AiProperties;
import org.junit.jupiter.api.Test;

class AgentCapabilitiesTest {

    private final AgentCapabilities capabilities =
            new AgentCapabilities(new WebSearchGateway(new AiProperties()));

    @Test
    void registersTheRuntimeTools() {
        var tools = capabilities.tools().collectList().block();

        assertThat(tools).extracting("key")
                .containsExactly(GenerateMediaTool.NAME, WebTools.SEARCH, WebTools.FETCH);
        assertThat(tools).extracting("enabled").containsExactly(true, false, true);
    }

    @Test
    void exposesSearchWhenThePlatformSearchServiceIsConfigured() {
        var properties = new AiProperties();
        properties.getWebSearch().setEnabled(true);
        properties.getWebSearch().setBaseUrl("https://search.example.com");
        var configured = new AgentCapabilities(new WebSearchGateway(properties));

        var tools = configured.tools().collectList().block();

        assertThat(tools).filteredOn(tool -> WebTools.SEARCH.equals(tool.key()))
                .singleElement()
                .extracting("enabled")
                .isEqualTo(true);
    }

    @Test
    void exposesGroupedSkillsWithInstructions() {
        var skills = capabilities.skills().collectList().block();

        assertThat(skills).extracting("key").containsExactly(
                "audio", "table", "document", "image", "video", "writing", "weekly", "translate", "ppt", "meeting");
        assertThat(skills).extracting("group").contains("shortcut", "skill");
        assertThat(capabilities.find("table").orElseThrow().instructions()).isNotBlank();
        assertThat(capabilities.find("image").orElseThrow().instructions()).isNull();
    }

    @Test
    void resolvesUnknownSkillsToEmpty() {
        assertThat(capabilities.find("missing")).isEmpty();
        assertThat(capabilities.find(" ")).isEmpty();
    }
}
