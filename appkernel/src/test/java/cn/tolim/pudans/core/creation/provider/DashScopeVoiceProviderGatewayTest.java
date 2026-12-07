package cn.tolim.pudans.core.creation.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.core.ai.AiSupport;
import cn.tolim.pudans.core.ai.gateway.AiChannelSecrets;
import cn.tolim.pudans.core.ai.provider.AiProviderHttp;
import cn.tolim.pudans.core.storage.StorageTransfer;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelEntity;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelModelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiChannelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiDefaultModelRepository;
import cn.tolim.pudans.infra.r2dbc.ai.AiModelRepository;
import cn.tolim.pudans.infra.r2dbc.creation.AssetRepository;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class DashScopeVoiceProviderGatewayTest {

    @Mock
    AiChannelRepository channels;

    @Mock
    AiChannelSecrets secrets;

    @Mock
    AiProviderHttp http;

    @Mock
    AssetRepository assets;

    @Mock
    StorageTransfer storageTransfer;

    @Mock
    AiModelRepository models;

    @Mock
    AiChannelModelRepository channelModels;

    @Mock
    AiDefaultModelRepository defaults;

    @Mock
    DashScopeMediaClient media;

    private DashScopeVoiceProviderGateway gateway;

    @BeforeEach
    void setUp() {
        gateway = new DashScopeVoiceProviderGateway(
                channels, secrets, http, assets, storageTransfer, models, channelModels, defaults, media);
    }

    @Test
    void synthesizesPreviewWithTheStoredProviderVoice() {
        var channel = new AiChannelEntity();
        channel.setBaseUrl("https://dashscope.aliyuncs.com/compatible-mode/v1");
        channel.setProvider("dashscope");
        channel.setStatus(AiSupport.ACTIVE);
        when(channels.findAllByWorkspace("workspace-a")).thenReturn(Flux.just(channel));
        when(secrets.resolve(channel)).thenReturn(Mono.just(Map.of("apiKey", "api-key")));
        when(media.speech(any(DashScopeMediaClient.SpeechRequest.class)))
                .thenReturn(Mono.just(new DashScopeMediaClient.SpeechResult(
                        "request-1", "http://audio.example/preview.wav", null)));

        var preview = gateway.preview(
                "workspace-a",
                "qwen-audio-3.1-tts-flash",
                "provider-voice-1",
                "Hello, this is a preview.",
                "en");

        StepVerifier.create(preview)
                .assertNext(audio -> assertThat(audio.url()).isEqualTo("https://audio.example/preview.wav"))
                .verifyComplete();

        var request = ArgumentCaptor.forClass(DashScopeMediaClient.SpeechRequest.class);
        org.mockito.Mockito.verify(media).speech(request.capture());
        assertThat(request.getValue().model()).isEqualTo("qwen-audio-3.1-tts-flash");
        assertThat(request.getValue().voice()).isEqualTo("provider-voice-1");
        assertThat(request.getValue().format()).isEqualTo("wav");
        assertThat(request.getValue().language()).isEqualTo("en");
    }
}
