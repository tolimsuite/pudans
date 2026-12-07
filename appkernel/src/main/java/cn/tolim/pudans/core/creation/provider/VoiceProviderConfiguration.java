package cn.tolim.pudans.core.creation.provider;

import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.infra.exception.ApiException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import reactor.core.publisher.Mono;

@Configuration(proxyBeanMethods = false)
class VoiceProviderConfiguration {

    @Bean
    @ConditionalOnMissingBean(VoiceProviderGateway.class)
    VoiceProviderGateway voiceProviderGateway() {
        return new UnavailableVoiceProviderGateway();
    }

    private static final class UnavailableVoiceProviderGateway
            implements VoiceProviderGateway {

        @Override
        public String provider() {
            return QWEN_PROVIDER;
        }

        @Override
        public boolean configured() {
            return false;
        }

        @Override
        public Mono<CreatedVoice> create(VoiceRegistration registration) {
            return Mono.error(new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "voice-provider-not-configured",
                    "音色服务尚未配置，暂时无法克隆或设计音色。"));
        }

        @Override
        public Mono<Void> delete(String workspaceId, String providerVoiceId) {
            return Mono.error(new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "voice-provider-not-configured",
                    "音色服务尚未配置，暂时无法删除音色。"));
        }

        @Override
        public Mono<PreviewAudio> preview(
                String workspaceId,
                String providerModelId,
                String providerVoiceId,
                String text,
                String language) {
            return Mono.error(new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "voice-provider-not-configured",
                    "音色服务尚未配置，暂时无法试听音色。"));
        }
    }
}
