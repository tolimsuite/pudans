package cn.tolim.pudans.contract.creation.dto;

import cn.tolim.pudans.contract.creation.VoiceProfile;
import java.time.Instant;
import java.util.List;

public record VoiceProfilePage(
        List<VoiceProfile> items,
        String nextCursor,
        int limit,
        String emptyState,
        Instant generatedAt) {}
