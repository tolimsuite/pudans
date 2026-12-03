package cn.tolim.pudans.core.ai.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.core.ai.provider.AiProviders;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelEntity;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelModelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelRepository;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class AiChannelsTest {

    @Mock
    AiChannelRepository channels;

    @Mock
    AiChannelModelRepository channelModels;

    @Mock
    AiChannelSecrets secrets;

    @Mock
    AiChannelProbe probe;

    @Mock
    AiProviders providers;

    private AiChannels service;

    @BeforeEach
    void setUp() {
        service = new AiChannels(channels, channelModels, secrets, probe, providers);
    }

    @Test
    void resolvesTheActiveProviderChannelWithCredentials() {
        var disabled = channel("deepseek", "disabled");
        var active = channel("deepseek", "active");
        var other = channel("minimax", "active");
        when(channels.findAll()).thenReturn(Flux.just(disabled, active, other));
        when(secrets.resolve(active)).thenReturn(Mono.just(Map.of("apiKey", "secret")));

        StepVerifier.create(service.resolveActiveProvider("deepseek"))
                .assertNext(resolved -> {
                    assertThat(resolved.channel()).isSameAs(active);
                    assertThat(resolved.credentials()).containsEntry("apiKey", "secret");
                })
                .verifyComplete();
    }

    @Test
    void reportsWhenNoActiveProviderChannelIsConfigured() {
        when(channels.findAll()).thenReturn(Flux.just(channel("minimax", "active")));

        StepVerifier.create(service.resolveActiveProvider("deepseek"))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode())
                            .isEqualTo("ai-channel-not-configured");
                })
                .verify();
    }

    private static AiChannelEntity channel(String provider, String status) {
        var channel = new AiChannelEntity();
        channel.setProvider(provider);
        channel.setStatus(status);
        channel.setCredentialCiphertext(Map.of("apiKey", "enc:value"));
        return channel;
    }
}
