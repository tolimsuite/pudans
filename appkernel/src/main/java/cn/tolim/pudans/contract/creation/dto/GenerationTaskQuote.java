package cn.tolim.pudans.contract.creation.dto;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;

public record GenerationTaskQuote(
        UUID pricingRuleId,
        String pricingMode,
        UUID modelId,
        String mediaType,
        String operation,
        String currency,
        BigDecimal credits,
        String unit,
        BigDecimal units,
        Map<String, BigDecimal> usage,
        BigDecimal multiplier,
        boolean peak) {}
