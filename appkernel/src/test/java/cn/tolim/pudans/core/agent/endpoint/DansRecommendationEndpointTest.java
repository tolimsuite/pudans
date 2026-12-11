package cn.tolim.pudans.core.agent.endpoint;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.dto.DansRecommendationItem;
import cn.tolim.pudans.contract.agent.dto.DansRecommendationView;
import cn.tolim.pudans.extension.contract.ConfigMap;
import cn.tolim.pudans.extension.contract.Metadata;
import cn.tolim.pudans.extension.contract.ReactiveExtensionClient;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class DansRecommendationEndpointTest {

    private static final String CONFIG_MAP_NAME = "dans-recommendations";

    @Mock
    ReactiveExtensionClient client;

    private WebTestClient web;

    @BeforeEach
    void setUp() {
        var endpoint = new DansRecommendationEndpoint(client);
        web = WebTestClient.bindToRouterFunction(endpoint.endpoint()).build();
    }

    @Test
    void chatModeReturnsFourDistinctItemsFromTheChatPool() {
        when(client.fetch(ConfigMap.class, CONFIG_MAP_NAME)).thenReturn(Mono.just(configMap()));

        for (var attempt = 0; attempt < 20; attempt++) {
            var view = request("/dans/-/recommendations?mode=chat");

            assertThat(view.mode()).isEqualTo("chat");
            assertThat(view.items()).hasSize(4);
            assertThat(view.items())
                    .extracting(DansRecommendationItem::prompt)
                    .allSatisfy(prompt -> assertThat(prompt).startsWith("chat-"))
                    .doesNotHaveDuplicates();
        }
    }

    @Test
    void workModeReturnsFourDistinctItemsFromTheWorkPool() {
        when(client.fetch(ConfigMap.class, CONFIG_MAP_NAME)).thenReturn(Mono.just(configMap()));

        for (var attempt = 0; attempt < 20; attempt++) {
            var view = request("/dans/-/recommendations?mode=work");

            assertThat(view.mode()).isEqualTo("work");
            assertThat(view.items()).hasSize(4);
            assertThat(view.items())
                    .extracting(DansRecommendationItem::prompt)
                    .allSatisfy(prompt -> assertThat(prompt).startsWith("work-"))
                    .doesNotHaveDuplicates();
        }
    }

    @Test
    void keepsSkillMetadataOnRecommendationItems() {
        var configMap = configMap();
        configMap.setData(Map.of(
                "work",
                "[{\"prompt\":\"写调研报告\",\"skillId\":\"document\",\"skillLabel\":\"云文档\",\"skillKind\":\"document\"}]"));

        when(client.fetch(ConfigMap.class, CONFIG_MAP_NAME)).thenReturn(Mono.just(configMap));

        var view = request("/dans/-/recommendations?mode=work");
        var item = view.items().getFirst();

        assertThat(item.skillId()).isEqualTo("document");
        assertThat(item.skillLabel()).isEqualTo("云文档");
        assertThat(item.skillKind()).isEqualTo("document");
    }

    @Test
    void missingModeFallsBackToChat() {
        when(client.fetch(ConfigMap.class, CONFIG_MAP_NAME)).thenReturn(Mono.just(configMap()));

        var view = request("/dans/-/recommendations");

        assertThat(view.mode()).isEqualTo("chat");
        assertThat(view.items()).hasSize(4);
    }

    @Test
    void unknownModeIsRejected() {
        web.get()
                .uri("/dans/-/recommendations?mode=video")
                .exchange()
                .expectStatus()
                .isBadRequest();
    }

    @Test
    void missingConfigMapReturnsAnEmptyPool() {
        when(client.fetch(ConfigMap.class, CONFIG_MAP_NAME)).thenReturn(Mono.empty());

        var view = request("/dans/-/recommendations?mode=chat");

        assertThat(view.items()).isEmpty();
    }

    @Test
    void malformedPoolReturnsAnEmptyList() {
        var configMap = configMap();
        configMap.setData(Map.of("chat", "not-json"));

        when(client.fetch(ConfigMap.class, CONFIG_MAP_NAME)).thenReturn(Mono.just(configMap));

        var view = request("/dans/-/recommendations?mode=chat");

        assertThat(view.items()).isEmpty();
    }

    private DansRecommendationView request(String uri) {
        return web.get()
                .uri(uri)
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody(DansRecommendationView.class)
                .returnResult()
                .getResponseBody();
    }

    private static ConfigMap configMap() {
        var chatItems = new ArrayList<String>();
        var workItems = new ArrayList<String>();
        for (var index = 1; index <= 8; index++) {
            chatItems.add("{\"prompt\":\"chat-" + index + "\"}");
            workItems.add("{\"prompt\":\"work-" + index + "\"}");
        }

        var metadata = new Metadata();
        metadata.setName(CONFIG_MAP_NAME);

        var configMap = new ConfigMap();
        configMap.setMetadata(metadata);
        configMap.setData(Map.of(
                "chat", "[" + String.join(",", chatItems) + "]",
                "work", "[" + String.join(",", workItems) + "]"));

        return configMap;
    }
}
