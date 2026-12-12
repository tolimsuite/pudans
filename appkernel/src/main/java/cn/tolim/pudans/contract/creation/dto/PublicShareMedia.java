package cn.tolim.pudans.contract.creation.dto;

public record PublicShareMedia(
        String url,
        String contentType,
        Long size,
        Integer width,
        Integer height,
        Long durationMs) {}
