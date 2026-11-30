package cn.tolim.pudans.core.agent.sandbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class E2bSandboxClientTest {

    private SandboxProperties properties;

    private E2bSandboxClient client;

    @BeforeEach
    void setUp() {
        properties = new SandboxProperties();
        properties.setProvider("e2b");
        properties.getE2b().setApiKey("e2b-key");
        properties.getE2b().setTemplate("pudans-test-template");
        properties.getE2b().setWorkspaceRoot("/home/user");
        client = new E2bSandboxClient(properties);
    }

    @Test
    void restoresThePersistedE2bState() {
        var state = "{\"sandboxId\":\"e2b-sandbox-1\","
                + "\"workspaceRoot\":\"/home/user\","
                + "\"templateId\":\"pudans-workspace\","
                + "\"sandboxDomain\":\"e2b.app\","
                + "\"envdAccessToken\":\"token\","
                + "\"persistenceMode\":\"TAR\"}";

        var session = client.resume(state);

        assertThat(session.providerSandboxId()).isEqualTo("e2b-sandbox-1");
        assertThat(session.workspaceRoot()).isEqualTo("/home/user");
        assertThat(session.providerState())
                .contains("\"sandboxId\":\"e2b-sandbox-1\"")
                .contains("\"templateId\":\"pudans-workspace\"")
                .contains("\"envdAccessToken\":\"token\"");
    }

    @Test
    void rejectsNativeSnapshotPersistence() {
        properties.getE2b().setPersistenceMode("NATIVE_SNAPSHOT");
        var session = client.create("/home/user", "pudans-test-template", null);

        assertThatThrownBy(session::start)
                .isInstanceOfSatisfying(SandboxGateway.Failure.class, failure -> {
                    assertThat(failure.code()).isEqualTo("sandbox-provider-not-configured");
                    assertThat(failure.getMessage()).contains("TAR");
                });
    }

    @Test
    void prefersTheConfiguredDomainOverTheProviderResponseDomain() {
        assertThat(E2bSandboxClient.resolveDomain(
                        "cn-beijing.e2b.fc.aliyuncs.com", "e2b.app"))
                .isEqualTo("cn-beijing.e2b.fc.aliyuncs.com");
    }

    @Test
    void readsTheRunningCountAndRequestParametersFromTheE2bResponse() throws Exception {
        var query = new AtomicReference<String>();
        var apiKey = new AtomicReference<String>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v2/sandboxes", exchange -> {
            query.set(exchange.getRequestURI().getQuery());
            apiKey.set(exchange.getRequestHeaders().getFirst("X-API-Key"));
            exchange.getResponseHeaders().add("X-Total-Running", "4");
            exchange.sendResponseHeaders(200, -1);
            exchange.close();
        });
        server.start();
        try {
            properties.setEnabled(true);
            properties.getE2b().setApiBaseUrl(
                    "http://127.0.0.1:" + server.getAddress().getPort());

            assertThat(client.runningCount()).isEqualTo(4L);
            assertThat(query.get()).contains("state=running").contains("limit=1");
            assertThat(apiKey.get()).isEqualTo("e2b-key");
        } finally {
            server.stop(0);
        }
    }

    @Test
    void failsClosedWhenTheE2bCountEndpointRespondsWithAnError() throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v2/sandboxes", exchange -> {
            exchange.sendResponseHeaders(500, -1);
            exchange.close();
        });
        server.start();
        try {
            properties.setEnabled(true);
            properties.getE2b().setApiBaseUrl(
                    "http://127.0.0.1:" + server.getAddress().getPort());

            assertThatThrownBy(client::runningCount)
                    .isInstanceOfSatisfying(SandboxGateway.Failure.class, failure ->
                            assertThat(failure.code())
                                    .isEqualTo("sandbox-provider-unavailable"));
        } finally {
            server.stop(0);
        }
    }

    @Test
    void rejectsTheRunningCountWhenTheE2bProviderIsNotConfigured() {
        properties.setEnabled(false);

        assertThatThrownBy(client::runningCount)
                .isInstanceOfSatisfying(SandboxGateway.Failure.class, failure ->
                        assertThat(failure.code())
                                .isEqualTo("sandbox-provider-not-configured"));
    }
}
