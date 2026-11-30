package cn.tolim.pudans.infra.contract.dashboard;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Map;

@Schema(description = "Sandbox instance totals grouped by lifecycle status.")
public record SandboxStatusSummary(long total, Map<String, Long> statuses) {}
