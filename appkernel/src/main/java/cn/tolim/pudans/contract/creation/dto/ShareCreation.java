package cn.tolim.pudans.contract.creation.dto;

import java.time.Instant;
import java.util.UUID;

public record ShareCreation(
        UUID id,
        String token,
        String url,
        Instant expiresAt) {}
