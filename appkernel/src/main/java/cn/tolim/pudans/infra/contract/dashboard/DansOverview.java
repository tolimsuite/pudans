package cn.tolim.pudans.infra.contract.dashboard;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "DANS platform overview counters for adapted models and sandbox instances.")
public record DansOverview(
        long adaptedModels, SandboxStatusSummary sandboxes, SandboxLiveSummary liveSandboxes) {}
