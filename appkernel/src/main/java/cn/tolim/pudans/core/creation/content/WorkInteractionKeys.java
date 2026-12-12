package cn.tolim.pudans.core.creation.content;

import java.util.UUID;

final class WorkInteractionKeys {

    private WorkInteractionKeys() {}

    static String view(UUID workId, String ownerId) {
        return "creation:work:view:" + workId + ":" + ownerId;
    }

    static String interactionRate(String ownerId, String interaction) {
        return "creation:work:interaction:rate:" + ownerId + ":" + interaction;
    }

    static String share(UUID workId, String ownerId) {
        return "creation:work:share:" + workId + ":" + ownerId;
    }
}
