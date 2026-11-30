package cn.tolim.pudans.extension.router;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.webhook.Webhook;
import cn.tolim.pudans.core.rbac.BuiltinEntityPolicy;
import cn.tolim.pudans.extension.contract.GroupVersionKind;
import cn.tolim.pudans.extension.contract.Metadata;
import cn.tolim.pudans.extension.contract.ReactiveExtensionClient;
import cn.tolim.pudans.extension.contract.Scheme;
import cn.tolim.pudans.extension.contract.Unstructured;
import io.swagger.v3.core.util.Json;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.reactive.function.server.ServerRequest;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class ExtensionCreateHandlerTest {

    private static final String NAME = "Pudans test测试连通";

    private static final String ENCODED_LOCATION =
            "/apis/api.pudans.tolim.cn/v1alpha1/webhooks/Pudans%20test%E6%B5%8B%E8%AF%95%E8%BF%9E%E9%80%9A";

    @Mock
    ReactiveExtensionClient client;

    @Mock
    BuiltinEntityPolicy builtinEntityPolicy;

    @Mock
    ServerRequest request;

    @Test
    void createdResponseEncodesResourceNameInLocation() {
        var scheme = new Scheme(
                Webhook.class,
                new GroupVersionKind(Webhook.GROUP, Webhook.VERSION, Webhook.KIND),
                "webhooks",
                "webhook",
                Json.mapper().createObjectNode());
        var handler = new ExtensionCreateHandler(scheme, client, builtinEntityPolicy);
        var payload = new Unstructured(Map.of(
                "apiVersion", Webhook.GROUP + "/" + Webhook.VERSION,
                "kind", Webhook.KIND,
                "metadata", new LinkedHashMap<>(Map.of("name", NAME))));
        var created = new Webhook();
        var metadata = new Metadata();
        metadata.setName(NAME);
        created.setMetadata(metadata);

        when(request.bodyToMono(Unstructured.class)).thenReturn(Mono.just(payload));
        lenient().when(builtinEntityPolicy.checkCreate(any(), any())).thenReturn(Mono.empty());
        when(client.create(any(Unstructured.class))).thenReturn(Mono.just(payload));
        when(client.get(Webhook.class, NAME)).thenReturn(Mono.just(created));

        var response = handler.handle(request).block();

        assertThat(response).isNotNull();
        assertThat(response.statusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(response.headers().getLocation()).isNotNull();
        assertThat(response.headers().getLocation().toASCIIString()).isEqualTo(ENCODED_LOCATION);
    }
}
