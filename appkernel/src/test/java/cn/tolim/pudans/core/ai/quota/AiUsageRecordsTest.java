package cn.tolim.pudans.core.ai.quota;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.ai.AiUsageRecord;
import cn.tolim.pudans.infra.r2dbc.ai.quota.AiUsageRecordRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class AiUsageRecordsTest {

    private static final Instant NOW = Instant.parse("2026-12-01T05:00:00Z");

    private static final UUID RUN_ID = UUID.fromString("00000000-0000-0000-0000-000000000011");

    private static final UUID MODEL_ID = UUID.fromString("00000000-0000-0000-0000-000000000012");

    private static final UUID CHANNEL_ID = UUID.fromString("00000000-0000-0000-0000-000000000013");

    private static final UUID RULE_ID = UUID.fromString("00000000-0000-0000-0000-000000000014");

    @Mock
    AiUsageRecordRepository records;

    @Mock
    AiPricing pricing;

    private AiUsageRecords usageRecords;

    @BeforeEach
    void setUp() {
        usageRecords = new AiUsageRecords(records, pricing);
        usageRecords.setClock(Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void recordsAQuotedTokenUsageWithoutRepricing() {
        var context = context();
        var quote = new AiPricing.PriceQuote(
                RULE_ID, "token", new BigDecimal("1.2500"), BigDecimal.ONE, false);
        when(records.findByIdempotencyKey(context.idempotencyKey())).thenReturn(Mono.empty());
        when(records.insert(any())).thenAnswer(invocation -> Mono.just(invocation.getArgument(0)));

        var record = usageRecords.recordTokens(context, quote, 2).block();

        assertThat(record).isNotNull();
        assertThat(record.credits()).isEqualByComparingTo("1.2500");
        assertThat(record.toolCalls()).isEqualTo(2);
        assertThat(record.pricingRuleId()).isEqualTo(RULE_ID);
        assertThat(record.windowKind()).isEqualTo("token");
        assertThat(record.occurredAt()).isEqualTo(NOW);
        verify(records).insert(record);
        verifyNoInteractions(pricing);
    }

    @Test
    void returnsTheExistingRecordForTheSameIdempotencyKey() {
        var context = context();
        var existing = record(context);
        var quote = new AiPricing.PriceQuote(
                RULE_ID, "token", new BigDecimal("1.2500"), BigDecimal.ONE, false);
        when(records.findByIdempotencyKey(context.idempotencyKey())).thenReturn(Mono.just(existing));

        var record = usageRecords.recordTokens(context, quote, 2).block();

        assertThat(record).isSameAs(existing);
        verify(records, never()).insert(any());
        verifyNoInteractions(pricing);
    }

    @Test
    void pricesTokenUsageWhenTheCallerHasNotQuotedIt() {
        var context = context();
        var usage = new AiPricing.TokenUsage(
                BigDecimal.valueOf(10), BigDecimal.ZERO, BigDecimal.valueOf(20));
        var quote = new AiPricing.PriceQuote(
                RULE_ID, "token", new BigDecimal("2.5000"), BigDecimal.ONE, false);
        when(records.findByIdempotencyKey(context.idempotencyKey())).thenReturn(Mono.empty());
        when(pricing.quoteTokens(MODEL_ID, usage, NOW)).thenReturn(Mono.just(quote));
        when(records.insert(any())).thenAnswer(invocation -> Mono.just(invocation.getArgument(0)));

        var record = usageRecords.recordTokens(context, usage).block();

        assertThat(record).isNotNull();
        assertThat(record.credits()).isEqualByComparingTo("2.5000");
        assertThat(record.pricingRuleId()).isEqualTo(RULE_ID);
        verify(records).insert(record);
    }

    private static AiUsageRecords.UsageContext context() {
        return new AiUsageRecords.UsageContext(
                "alice",
                "workspace-a",
                RUN_ID,
                null,
                null,
                MODEL_ID,
                CHANNEL_ID,
                null,
                NOW,
                "settled",
                "agent-run:" + RUN_ID + ":usage");
    }

    private static AiUsageRecord record(AiUsageRecords.UsageContext context) {
        return new AiUsageRecord(
                UUID.randomUUID(),
                context.ownerId(),
                context.workspaceId(),
                context.runId(),
                context.taskId(),
                context.toolCallId(),
                context.modelId(),
                context.channelId(),
                context.mcpToolKey(),
                BigDecimal.ZERO,
                new BigDecimal("1.2500"),
                2,
                0,
                RULE_ID,
                "token",
                context.occurredAt(),
                context.status(),
                context.idempotencyKey(),
                NOW);
    }
}
