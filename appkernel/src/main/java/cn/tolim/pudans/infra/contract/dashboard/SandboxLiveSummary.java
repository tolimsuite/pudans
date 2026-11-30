package cn.tolim.pudans.infra.contract.dashboard;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Realtime sandbox provider counters; running is null unless status is OK.")
public record SandboxLiveSummary(String status, Long running) {

    public static final String OK = "OK";

    public static final String NOT_CONFIGURED = "NOT_CONFIGURED";

    public static final String UNAVAILABLE = "UNAVAILABLE";
}
