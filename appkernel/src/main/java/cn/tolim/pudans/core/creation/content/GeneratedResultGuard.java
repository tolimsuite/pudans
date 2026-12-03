package cn.tolim.pudans.core.creation.content;

import cn.tolim.pudans.contract.creation.Asset;
import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.contract.creation.GenerationTask;
import cn.tolim.pudans.core.creation.archive.Assets;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.util.Objects;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import reactor.core.publisher.Mono;

final class GeneratedResultGuard {

    private GeneratedResultGuard() {}

    static Mono<Asset> require(
            Assets assets,
            RequestIdentity identity,
            GenerationTask task,
            UUID resultAssetId,
            Messages messages) {
        if (task.status() != GenerationTask.Status.SUCCEEDED) {
            return Mono.error(new ApiException(
                    HttpStatus.CONFLICT, messages.notSucceededCode(), messages.notSucceededMessage()));
        }
        if (task.resultAssetIds().isEmpty()) {
            return Mono.error(new ApiException(
                    HttpStatus.CONFLICT, messages.resultsMissingCode(), messages.resultsMissingMessage()));
        }
        var belongsToTask = task.resultAssetIds().stream()
                .map(ContentText::parseUuid)
                .anyMatch(resultAssetId::equals);
        if (!belongsToTask) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, messages.invalidCode(), messages.invalidMessage()));
        }
        return assets.require(identity, resultAssetId).flatMap(asset -> {
            if (!Objects.equals(asset.generationTaskId(), task.id())
                    || !CreationValues.ASSET_STATUS_ACTIVE.equals(asset.status())) {
                return Mono.error(new ApiException(
                        HttpStatus.BAD_REQUEST, messages.invalidCode(), messages.invalidAssetMessage()));
            }
            return Mono.just(asset);
        });
    }

    record Messages(
            String notSucceededCode,
            String notSucceededMessage,
            String resultsMissingCode,
            String resultsMissingMessage,
            String invalidCode,
            String invalidMessage,
            String invalidAssetMessage) {}
}
