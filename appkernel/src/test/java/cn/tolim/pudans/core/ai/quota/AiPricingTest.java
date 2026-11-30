package cn.tolim.pudans.core.ai.quota;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.AiPeakWindow;
import cn.tolim.pudans.contract.ai.AiPriceRule;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.ai.AiPriceRuleRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class AiPricingTest {

    private static final Instant PEAK_TIME = Instant.parse("2026-11-25T06:30:00Z");

    private static final Instant OFFPEAK_TIME = Instant.parse("2026-11-25T02:30:00Z");

    @Mock
    AiPriceRuleRepository rules;

    private AiPricing pricing;

    @BeforeEach
    void setUp() {
        pricing = new AiPricing(rules);
    }

    @Test
    void pricesInputCachedAndOutputTokensAtThePeakMultiplier() {
        var rule = tokenRule(new BigDecimal("1.5"), new BigDecimal("0.5"));

        var quote = AiPricing.quoteTokens(
                rule,
                new AiPricing.TokenUsage(
                        new BigDecimal("12000"),
                        new BigDecimal("4000"),
                        new BigDecimal("3000")),
                PEAK_TIME);

        assertThat(quote.credits()).isEqualByComparingTo("6.0000");
        assertThat(quote.peak()).isTrue();
        assertThat(quote.multiplier()).isEqualByComparingTo("1.5");
    }

    @Test
    void pricesTokensAtTheOffpeakMultiplierOutsideConfiguredWindows() {
        var rule = tokenRule(new BigDecimal("1.5"), new BigDecimal("0.5"));

        var quote = AiPricing.quoteTokens(
                rule,
                new AiPricing.TokenUsage(
                        new BigDecimal("12000"),
                        new BigDecimal("4000"),
                        new BigDecimal("3000")),
                OFFPEAK_TIME);

        assertThat(quote.credits()).isEqualByComparingTo("2.0000");
        assertThat(quote.peak()).isFalse();
        assertThat(quote.multiplier()).isEqualByComparingTo("0.5");
    }

    @Test
    void pricesUnitCreditsFromBaseAndUnits() {
        var rule = unitRule(BigDecimal.ZERO);

        var quote = AiPricing.quoteUnits(rule, new BigDecimal("2"), OFFPEAK_TIME);

        assertThat(quote.credits()).isEqualByComparingTo("2.5000");
    }

    @Test
    void appliesTheMinimumCreditFloor() {
        var rule = unitRule(new BigDecimal("4"));

        var quote = AiPricing.quoteUnits(rule, new BigDecimal("2"), OFFPEAK_TIME);

        assertThat(quote.credits()).isEqualByComparingTo("4.0000");
    }

    @Test
    void pricesMcpCallsWithThePeakMultiplier() {
        var rule = mcpRule();

        var quote = AiPricing.quoteMcp(rule, 3, PEAK_TIME);

        assertThat(quote.credits()).isEqualByComparingTo("9.0000");
        assertThat(quote.peak()).isTrue();
    }

    @Test
    void rejectsAMediaQuoteWhenTheRuleUsesAnotherPricingMode() {
        var rule = tokenRule(BigDecimal.ONE, BigDecimal.ONE);
        when(rules.findEffectiveModel(rule.modelId(), OFFPEAK_TIME)).thenReturn(Mono.just(rule));

        StepVerifier.create(pricing.quoteMedia(
                        rule.modelId(), Map.of("image", BigDecimal.ONE), OFFPEAK_TIME))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(409);
                            assertThat(api.getCode()).isEqualTo("ai-price-rule-mode-mismatch");
                        }))
                .verify();
    }

    @Test
    void quotesImagesByTheImageUnitFromTheRule() {
        var rule = unitRule("image", BigDecimal.ZERO);
        when(rules.findEffectiveModel(rule.modelId(), OFFPEAK_TIME)).thenReturn(Mono.just(rule));

        var quote = pricing.quoteMedia(
                        rule.modelId(),
                        Map.of("request", BigDecimal.ONE, "image", new BigDecimal("3")),
                        OFFPEAK_TIME)
                .block();

        assertThat(quote).isNotNull();
        assertThat(quote.unit()).isEqualTo("image");
        assertThat(quote.units()).isEqualByComparingTo("3");
        assertThat(quote.credits()).isEqualByComparingTo("3.5000");
    }

    @Test
    void quotesVideoByTheSecondFromTheRule() {
        var rule = unitRule("video_second", BigDecimal.ZERO);
        when(rules.findEffectiveModel(rule.modelId(), OFFPEAK_TIME)).thenReturn(Mono.just(rule));

        var quote = pricing.quoteMedia(
                        rule.modelId(),
                        Map.of("request", BigDecimal.ONE, "video_second", new BigDecimal("5")),
                        OFFPEAK_TIME)
                .block();

        assertThat(quote).isNotNull();
        assertThat(quote.unit()).isEqualTo("video_second");
        assertThat(quote.units()).isEqualByComparingTo("5");
        assertThat(quote.credits()).isEqualByComparingTo("5.5000");
    }

    @Test
    void quotesAudioByTheSecondFromTheRule() {
        var rule = unitRule("audio_second", BigDecimal.ZERO);
        when(rules.findEffectiveModel(rule.modelId(), OFFPEAK_TIME)).thenReturn(Mono.just(rule));

        var quote = pricing.quoteMedia(
                        rule.modelId(),
                        Map.of("request", BigDecimal.ONE, "audio_second", new BigDecimal("8")),
                        OFFPEAK_TIME)
                .block();

        assertThat(quote).isNotNull();
        assertThat(quote.unit()).isEqualTo("audio_second");
        assertThat(quote.units()).isEqualByComparingTo("8");
        assertThat(quote.credits()).isEqualByComparingTo("8.5000");
    }

    @Test
    void quotesSpeechByTheBilledCharacterFromTheRule() {
        var rule = unitRule("tts_character", BigDecimal.ZERO);
        when(rules.findEffectiveModel(rule.modelId(), OFFPEAK_TIME)).thenReturn(Mono.just(rule));

        var quote = pricing.quoteMedia(
                        rule.modelId(),
                        Map.of("request", BigDecimal.ONE, "tts_character", new BigDecimal("10")),
                        OFFPEAK_TIME)
                .block();

        assertThat(quote).isNotNull();
        assertThat(quote.unit()).isEqualTo("tts_character");
        assertThat(quote.units()).isEqualByComparingTo("10");
        assertThat(quote.credits()).isEqualByComparingTo("10.5000");
    }

    @Test
    void quotesARequestUnitWithoutGuessingAnotherDimension() {
        var rule = unitRule("request", BigDecimal.ZERO);
        when(rules.findEffectiveModel(rule.modelId(), OFFPEAK_TIME)).thenReturn(Mono.just(rule));

        var quote = pricing.quoteMedia(
                        rule.modelId(),
                        Map.of("request", BigDecimal.ONE, "image", new BigDecimal("9")),
                        OFFPEAK_TIME)
                .block();

        assertThat(quote).isNotNull();
        assertThat(quote.unit()).isEqualTo("request");
        assertThat(quote.units()).isEqualByComparingTo("1");
    }

    @Test
    void rejectsAMediaQuoteWhenNoConfiguredUnitIsAvailable() {
        var rule = unitRule("video_second", BigDecimal.ZERO);
        when(rules.findEffectiveModel(rule.modelId(), OFFPEAK_TIME)).thenReturn(Mono.just(rule));

        StepVerifier.create(pricing.quoteMedia(
                        rule.modelId(),
                        Map.of("request", BigDecimal.ONE, "image", BigDecimal.ONE),
                        OFFPEAK_TIME))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(409);
                            assertThat(api.getCode()).isEqualTo("ai-price-rule-unit-mismatch");
                        }))
                .verify();
    }

    @Test
    void failsClosedWhenNoMediaPriceRuleExists() {
        var modelId = UUID.randomUUID();
        when(rules.findEffectiveModel(modelId, OFFPEAK_TIME)).thenReturn(Mono.empty());

        StepVerifier.create(pricing.quoteMedia(
                        modelId, Map.of("image", BigDecimal.ONE), OFFPEAK_TIME))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(503);
                            assertThat(api.getCode()).isEqualTo("ai-price-rule-missing");
                        }))
                .verify();
    }

    @Test
    void rejectsNonPositiveMediaUnitsBeforeLoadingTheRule() {
        StepVerifier.create(pricing.quoteMedia(
                        UUID.randomUUID(), Map.of("image", BigDecimal.ZERO), OFFPEAK_TIME))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(400);
                            assertThat(api.getCode()).isEqualTo("ai-price-units-invalid");
                        }))
                .verify();

        verifyNoInteractions(rules);
    }

    private static AiPriceRule tokenRule(
            BigDecimal peakMultiplier, BigDecimal offpeakMultiplier) {
        return new AiPriceRule(
                UUID.randomUUID(),
                "model",
                "test-model",
                UUID.randomUUID(),
                null,
                "token",
                new BigDecimal("2"),
                new BigDecimal("1"),
                new BigDecimal("4"),
                BigDecimal.ZERO,
                null,
                BigDecimal.ZERO,
                BigDecimal.ZERO,
                BigDecimal.ZERO,
                peakWindows(),
                peakMultiplier,
                offpeakMultiplier,
                null,
                Instant.parse("2026-11-01T00:00:00Z"),
                null,
                Instant.parse("2026-11-01T00:00:00Z"),
                Instant.parse("2026-11-01T00:00:00Z"));
    }

    private static AiPriceRule unitRule(BigDecimal minimum) {
        return unitRule("image", minimum);
    }

    private static AiPriceRule unitRule(String unit, BigDecimal minimum) {
        return new AiPriceRule(
                UUID.randomUUID(),
                "model",
                "test-media",
                UUID.randomUUID(),
                null,
                "unit_credit",
                BigDecimal.ZERO,
                BigDecimal.ZERO,
                BigDecimal.ZERO,
                BigDecimal.ZERO,
                unit,
                new BigDecimal("2"),
                new BigDecimal("1"),
                minimum,
                peakWindows(),
                BigDecimal.ONE,
                new BigDecimal("0.5"),
                null,
                Instant.parse("2026-11-01T00:00:00Z"),
                null,
                Instant.parse("2026-11-01T00:00:00Z"),
                Instant.parse("2026-11-01T00:00:00Z"));
    }

    private static AiPriceRule mcpRule() {
        return new AiPriceRule(
                UUID.randomUUID(),
                "mcp_tool",
                "test-tool",
                null,
                "test-tool",
                "mcp_call",
                BigDecimal.ZERO,
                BigDecimal.ZERO,
                BigDecimal.ZERO,
                new BigDecimal("2"),
                null,
                BigDecimal.ZERO,
                BigDecimal.ZERO,
                BigDecimal.ZERO,
                peakWindows(),
                new BigDecimal("1.5"),
                new BigDecimal("0.5"),
                null,
                Instant.parse("2026-11-01T00:00:00Z"),
                null,
                Instant.parse("2026-11-01T00:00:00Z"),
                Instant.parse("2026-11-01T00:00:00Z"));
    }

    private static List<AiPeakWindow> peakWindows() {
        return List.of(new AiPeakWindow(
                List.of("wed"),
                "14:00",
                "18:00",
                "Asia/Shanghai"));
    }
}
