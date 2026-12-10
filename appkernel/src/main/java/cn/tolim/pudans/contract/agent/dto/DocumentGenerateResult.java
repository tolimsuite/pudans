package cn.tolim.pudans.contract.agent.dto;

public record DocumentGenerateResult(
        String assetId, String storageFileId, String name, long size, String contentType) {}
