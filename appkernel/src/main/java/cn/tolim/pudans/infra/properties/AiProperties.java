package cn.tolim.pudans.infra.properties;

import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.Duration;
import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.unit.DataSize;
import org.springframework.validation.annotation.Validated;

@Data
@Validated
@ConfigurationProperties(prefix = "pudans.ai")
public class AiProperties {

    @NotNull
    private Path credentialKeyFile = Path.of("keys", "ai-channel.key");

    @NotNull
    private Duration connectTimeout = Duration.ofSeconds(5);

    @NotNull
    private Duration responseTimeout = Duration.ofSeconds(20);

    @NotNull
    private Duration reservationTtl = Duration.ofMinutes(15);

    @NotNull
    private BigDecimal sandboxGenerationBudgetCredits = BigDecimal.valueOf(100);

    private int defaultTimeoutMs = 30000;

    @NotNull
    private WebSearch webSearch = new WebSearch();

    @NotNull
    private WebFetch webFetch = new WebFetch();

    @Data
    public static class WebSearch {

        private boolean enabled;

        private String baseUrl = "";

        @NotNull
        private Duration timeout = Duration.ofSeconds(10);
    }

    @Data
    public static class WebFetch {

        @NotNull
        private Duration connectTimeout = Duration.ofSeconds(5);

        @NotNull
        private Duration responseTimeout = Duration.ofSeconds(10);

        @NotNull
        private DataSize maxBytes = DataSize.ofMegabytes(2);

        private String userAgent = "Pudans-WebFetch/1.0";
    }
}
