package cn.tolim.pudans.core.agent.sandbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class AgentRunSandboxClientTest {

    private SandboxProperties properties;

    private AgentRunSandboxClient client;

    @BeforeEach
    void setUp() {
        properties = new SandboxProperties();
        properties.setApiKey("api-key");
        properties.setAccountId("account-1");
        properties.setRegion("cn-shanghai");
        properties.setTemplate("default-template");
        properties.setMcpServerUrl("https://mcp.example.com");
        properties.setWorkspaceRoot("/home/pudans/workspace");
        client = new AgentRunSandboxClient(properties);
    }

    @Test
    void restoresThePersistedAgentRunState() {
        var state = "{\"sandboxId\":\"01JSANDBOX0000000000000000\","
                + "\"workspaceRoot\":\"/home/pudans/workspace\","
                + "\"templateName\":\"working-template\","
                + "\"accountId\":\"account-1\","
                + "\"region\":\"cn-beijing\","
                + "\"mcpServerUrl\":\"https://mcp.example.com\","
                + "\"sandboxOwned\":true}";

        var session = client.resume(state);

        assertThat(session.providerSandboxId()).isEqualTo("01JSANDBOX0000000000000000");
        assertThat(session.workspaceRoot()).isEqualTo("/home/pudans/workspace");
        assertThat(session.providerState())
                .contains("\"sandboxId\":\"01JSANDBOX0000000000000000\"")
                .contains("\"templateName\":\"working-template\"")
                .contains("\"region\":\"cn-beijing\"");
    }

    @Test
    void rejectsAResumeWithoutProviderState() {
        assertThatThrownBy(() -> client.resume(""))
                .isInstanceOfSatisfying(SandboxGateway.Failure.class, failure ->
                        assertThat(failure.code()).isEqualTo("sandbox-state-missing"));
    }

    @Test
    void buildsTheConfiguredAliyuncsDataPlaneUrl() {
        assertThat(AgentRunSandboxClient.dataPlaneBaseUrl(null, "account-1", "cn-shanghai"))
                .isEqualTo("https://account-1.agentrun-data.cn-shanghai.aliyuncs.com");
        assertThat(AgentRunSandboxClient.dataPlaneBaseUrl(
                        "https://account-1.agentrun-data.cn-shanghai.aliyuncs.com/",
                        "ignored",
                        "ignored"))
                .isEqualTo("https://account-1.agentrun-data.cn-shanghai.aliyuncs.com");
    }

    @Test
    void rejectsAConfiguredDataPlaneUrlOutsideAliyuncs() {
        assertThatThrownBy(() -> AgentRunSandboxClient.dataPlaneBaseUrl(
                        "https://evil.example.com", "account-1", "cn-shanghai"))
                .isInstanceOfSatisfying(SandboxGateway.Failure.class, failure ->
                        assertThat(failure.code()).isEqualTo("sandbox-provider-not-configured"));
        assertThatThrownBy(() -> AgentRunSandboxClient.dataPlaneBaseUrl(
                        "http://account-1.agentrun-data.cn-shanghai.aliyuncs.com",
                        "account-1",
                        "cn-shanghai"))
                .isInstanceOfSatisfying(SandboxGateway.Failure.class, failure ->
                        assertThat(failure.code()).isEqualTo("sandbox-provider-not-configured"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"evil.com/", "evil.com#", "user@evil.com", "evil.com"})
    void rejectsAnUntrustedRegionBeforeBuildingTheDataPlaneUrl(String region) {
        assertThatThrownBy(() -> AgentRunSandboxClient.dataPlaneBaseUrl(
                        null, "account-1", region))
                .isInstanceOfSatisfying(SandboxGateway.Failure.class, failure ->
                        assertThat(failure.code()).isEqualTo("sandbox-provider-not-configured"));
    }

    @Test
    void doesNotSendARequestWhenTheConfiguredDataPlaneUrlIsUntrusted() throws Exception {
        var requests = new AtomicInteger();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            requests.incrementAndGet();
            exchange.sendResponseHeaders(404, -1);
            exchange.close();
        });
        server.start();
        try {
            properties.setDataPlaneBaseUrl("http://127.0.0.1:" + server.getAddress().getPort());
            var session = client.create("/home/pudans/workspace", "default-template", null);

            assertThatThrownBy(session::start)
                    .isInstanceOfSatisfying(SandboxGateway.Failure.class, failure ->
                            assertThat(failure.code()).isEqualTo("sandbox-provider-not-configured"));
            assertThat(requests).hasValue(0);
        } finally {
            server.stop(0);
        }
    }
}
