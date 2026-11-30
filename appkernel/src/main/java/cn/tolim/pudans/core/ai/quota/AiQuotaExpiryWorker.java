package cn.tolim.pudans.core.ai.quota;

import java.util.concurrent.atomic.AtomicBoolean;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

@Slf4j
@Component
@RequiredArgsConstructor
public class AiQuotaExpiryWorker {

    static final int BATCH_SIZE = 100;

    private static final long SCAN_DELAY_MS = 60_000L;

    private final AiQuotas quotas;

    private final AtomicBoolean scanning = new AtomicBoolean();

    // 固定延迟扫描过期预占，原子标记避免慢扫描重叠。
    @Scheduled(fixedDelay = SCAN_DELAY_MS)
    public void schedule() {
        if (!scanning.compareAndSet(false, true)) {
            return;
        }
        scan()
                .subscribeOn(Schedulers.boundedElastic())
                .doFinally(signal -> scanning.set(false))
                .subscribe(
                        ignored -> {},
                        error -> log.error("回收过期配额预占失败", error));
    }

    // 单次批量回收，失败向上抛出并由调度入口记录。
    Mono<Void> scan() {
        return quotas
                .reclaimExpired(BATCH_SIZE)
                .count()
                .doOnNext(count -> {
                    if (count > 0) {
                        log.info("已回收过期配额预占 {} 条", count);
                    }
                })
                .then();
    }
}
