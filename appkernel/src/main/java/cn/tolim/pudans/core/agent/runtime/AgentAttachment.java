package cn.tolim.pudans.core.agent.runtime;

import java.util.UUID;

public record AgentAttachment(
        UUID assetId,
        String name,
        String kind,
        String contentType,
        String storageFileId,
        String text) {

    public boolean image() {
        return "image".equals(kind);
    }
}
