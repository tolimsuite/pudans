package cn.tolim.pudans.contract.ai;

import java.time.Instant;

// 能力总开关覆盖表，无记录时按启用处理。
public record AiCapabilityState(
        String capabilityKey,
        boolean enabled,
        Instant updatedAt) {}
