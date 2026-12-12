package cn.tolim.pudans.contract.storage.dto;

import java.time.Instant;

public record StorageDownloadUrl(String url, Instant expiresAt) {}
