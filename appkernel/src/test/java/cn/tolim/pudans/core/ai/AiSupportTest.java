package cn.tolim.pudans.core.ai;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AiSupportTest {

    @Test
    void treatsRetiredCatalogEntriesAsTerminal() {
        assertThat(AiSupport.catalogStatus(Map.of(
                        "retired", true, "adaptationStatus", "AVAILABLE", "enabled", true)))
                .isEqualTo(AiSupport.RETIRED);
        assertThat(AiSupport.catalogStatus(Map.of(
                        "retired", false, "adaptationStatus", "AVAILABLE", "enabled", true)))
                .isNull();
    }

    @Test
    void reportsNonAvailableAdaptationBeforeTheEnabledFlag() {
        assertThat(AiSupport.catalogStatus(Map.of(
                        "adaptationStatus", "PLACEHOLDER", "enabled", false)))
                .isEqualTo("placeholder");
        assertThat(AiSupport.catalogStatus(Map.of(
                        "adaptationStatus", "UNAVAILABLE", "enabled", true)))
                .isEqualTo(AiSupport.UNAVAILABLE);
    }

    @Test
    void reportsExplicitlyDisabledCatalogEntriesAsUnavailable() {
        assertThat(AiSupport.catalogStatus(Map.of("enabled", false)))
                .isEqualTo(AiSupport.UNAVAILABLE);
        assertThat(AiSupport.catalogStatus(Map.of("enabled", true))).isNull();
    }

    @Test
    void ignoresMissingOrUnrelatedCatalogValues() {
        assertThat(AiSupport.catalogStatus(null)).isNull();
        assertThat(AiSupport.catalogStatus(Map.of())).isNull();
        assertThat(AiSupport.catalogStatus(Map.of("provider", "minimax", "retired", "true")))
                .isNull();
    }

    @Test
    void returnsEmptyMetadataForMissingCapabilities() {
        assertThat(AiSupport.catalogMetadata(null))
                .isEqualTo(new AiSupport.CatalogMetadata(null, null, null, null, null, null));
        assertThat(AiSupport.catalogMetadata(Map.of()))
                .isEqualTo(new AiSupport.CatalogMetadata(null, null, null, null, null, null));
    }

    @Test
    void mergesCatalogMetadataAndLetsAnyDisabledMediaWin() {
        var verified = Instant.parse("2026-11-20T01:02:03Z");
        var image = new LinkedHashMap<String, Object>();
        image.put("source", "capability-source");
        image.put(
                "catalog",
                Map.of(
                        "provider", "qwen",
                        "source", "catalog-source",
                        "adaptationStatus", "AVAILABLE",
                        "enabled", true,
                        "verifiedAt", verified));
        var capabilities = new LinkedHashMap<String, Object>();
        capabilities.put("image", image);
        capabilities.put("video", Map.of("catalog", Map.of("enabled", false)));

        var metadata = AiSupport.catalogMetadata(capabilities);

        assertThat(metadata.status()).isEqualTo(AiSupport.UNAVAILABLE);
        assertThat(metadata.provider()).isEqualTo("qwen");
        assertThat(metadata.source()).isEqualTo("catalog-source");
        assertThat(metadata.adaptationStatus()).isEqualTo("AVAILABLE");
        assertThat(metadata.enabled()).isFalse();
        assertThat(metadata.verifiedAt()).isEqualTo(verified);
    }

    @Test
    void aggregatesCatalogStatusBySeverityRegardlessOfCapabilityOrder() {
        var retiredLast = new LinkedHashMap<String, Object>();
        retiredLast.put("image", Map.of("catalog", Map.of("adaptationStatus", "placeholder")));
        retiredLast.put("video", Map.of("catalog", Map.of("retired", true)));
        var retiredFirst = new LinkedHashMap<String, Object>();
        retiredFirst.put("video", Map.of("catalog", Map.of("retired", true)));
        retiredFirst.put("image", Map.of("catalog", Map.of("adaptationStatus", "placeholder")));

        assertThat(AiSupport.catalogMetadata(retiredLast).status()).isEqualTo(AiSupport.RETIRED);
        assertThat(AiSupport.catalogMetadata(retiredFirst).status()).isEqualTo(AiSupport.RETIRED);

        var placeholderLast = new LinkedHashMap<String, Object>();
        placeholderLast.put("video", Map.of("catalog", Map.of("enabled", false)));
        placeholderLast.put("image", Map.of("catalog", Map.of("adaptationStatus", "placeholder")));
        var unavailableLast = new LinkedHashMap<String, Object>();
        unavailableLast.put("image", Map.of("catalog", Map.of("adaptationStatus", "IN_PROGRESS")));
        unavailableLast.put("video", Map.of("catalog", Map.of("enabled", false)));

        assertThat(AiSupport.catalogMetadata(placeholderLast).status()).isEqualTo("placeholder");
        assertThat(AiSupport.catalogMetadata(unavailableLast).status()).isEqualTo(AiSupport.UNAVAILABLE);
    }

    @Test
    void fallsBackToCapabilitySourceAndSkipsMalformedEntries() {
        var capabilities = new LinkedHashMap<String, Object>();
        capabilities.put("chat", "not-a-map");
        capabilities.put(
                "image", Map.of("source", "capability-source", "catalog", Map.of("enabled", "false")));
        capabilities.put("video", Map.of("catalog", "not-a-map"));

        var metadata = AiSupport.catalogMetadata(capabilities);

        assertThat(metadata.status()).isNull();
        assertThat(metadata.provider()).isNull();
        assertThat(metadata.source()).isEqualTo("capability-source");
        assertThat(metadata.enabled()).isNull();
        assertThat(metadata.verifiedAt()).isNull();
    }

    @Test
    void parsesVerifiedAtOnlyFromRealTimestamps() {
        var instant = Instant.parse("2026-11-20T01:02:03Z");

        assertThat(AiSupport.optionalInstant(instant)).isEqualTo(instant);
        assertThat(AiSupport.optionalInstant(" 2026-11-20T01:02:03Z ")).isEqualTo(instant);
        assertThat(AiSupport.optionalInstant("not-a-timestamp")).isNull();
        assertThat(AiSupport.optionalInstant(" ")).isNull();
        assertThat(AiSupport.optionalInstant(42)).isNull();
    }
}
