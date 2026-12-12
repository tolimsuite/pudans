package cn.tolim.pudans.contract.storage.dto;

import java.util.Map;

public record StorageDownloadUrlsResult(Map<String, StorageDownloadUrl> urls) {}
