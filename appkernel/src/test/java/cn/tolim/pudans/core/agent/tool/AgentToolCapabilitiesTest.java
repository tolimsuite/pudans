package cn.tolim.pudans.core.agent.tool;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class AgentToolCapabilitiesTest {

    // 工具目录必须与运行时注册的真实工具一致。
    @Test
    void exposesEveryRegisteredToolAsEnabled() {
        var tools = new AgentToolCapabilities().tools().collectList().block();

        assertThat(tools)
                .extracting(tool -> tool.key())
                .containsExactly(GenerateMediaTool.NAME, WebTools.SEARCH, WebTools.FETCH);
        assertThat(tools).allSatisfy(tool -> assertThat(tool.enabled()).isTrue());
    }
}
