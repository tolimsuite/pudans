package cn.tolim.pudans.core.ai.quota;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.properties.AiProperties;
import cn.tolim.pudans.infra.r2dbc.ai.quota.AiQuotaReservationRepository;
import java.math.BigDecimal;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class SandboxGenerationBudgetTest {

    private static final UUID RUN_ID = UUID.randomUUID();

    private static final BigDecimal LIMIT = BigDecimal.valueOf(100);

    @Mock
    AiQuotaReservationRepository reservations;

    private AiProperties properties;

    private SandboxGenerationBudget budget;

    @BeforeEach
    void setUp() {
        properties = new AiProperties();
        properties.setSandboxGenerationBudgetCredits(LIMIT);
        budget = new SandboxGenerationBudget(reservations, properties);
    }

    @Test
    void allowsAQuoteThatFitsTheRemainingRunBudget() {
        when(reservations.generationCreditsByRun(RUN_ID))
                .thenReturn(Mono.just(BigDecimal.valueOf(30)));

        StepVerifier.create(budget.check(RUN_ID, BigDecimal.valueOf(70))).verifyComplete();
    }

    @Test
    void rejectsAQuoteThatExceedsTheRemainingRunBudget() {
        when(reservations.generationCreditsByRun(RUN_ID))
                .thenReturn(Mono.just(BigDecimal.valueOf(30)));

        StepVerifier.create(budget.check(RUN_ID, BigDecimal.valueOf(71)))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(429);
                            assertThat(api.getCode())
                                    .isEqualTo("sandbox-generation-budget-exceeded");
                        }))
                .verify();
    }

    @Test
    void failsClosedWhenTheRunBudgetCannotBeRead() {
        when(reservations.generationCreditsByRun(RUN_ID))
                .thenReturn(Mono.error(new IllegalStateException("database unavailable")));

        StepVerifier.create(budget.check(RUN_ID, BigDecimal.ONE))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(503);
                            assertThat(api.getCode())
                                    .isEqualTo("sandbox-generation-budget-unavailable");
                        }))
                .verify();
    }

    @Test
    void rejectsAnUnconfiguredBudgetBeforeReadingUsage() {
        properties.setSandboxGenerationBudgetCredits(BigDecimal.ZERO);

        StepVerifier.create(budget.check(RUN_ID, BigDecimal.ONE))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(503);
                            assertThat(api.getCode())
                                    .isEqualTo("sandbox-generation-budget-not-configured");
                        }))
                .verify();

        verifyNoInteractions(reservations);
    }

    @Test
    void rejectsANegativeQuoteBeforeReadingUsage() {
        StepVerifier.create(budget.check(RUN_ID, BigDecimal.valueOf(-1)))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> {
                            assertThat(api.getStatusCode().value()).isEqualTo(400);
                            assertThat(api.getCode())
                                    .isEqualTo("sandbox-generation-budget-invalid");
                        }))
                .verify();

        verifyNoInteractions(reservations);
    }
}
