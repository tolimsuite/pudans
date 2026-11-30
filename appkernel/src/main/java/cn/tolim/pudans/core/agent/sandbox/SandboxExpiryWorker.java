package cn.tolim.pudans.core.agent.sandbox;

import cn.tolim.pudans.infra.r2dbc.agent.sandbox.SandboxStore;
import java.time.Clock;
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
public class SandboxExpiryWorker {

    static final int BATCH_SIZE = 100;

    private static final long SCAN_DELAY_MS = 60_000L;

    private final SandboxStore store;

    private final Sandboxes sandboxes;

    private final AtomicBoolean scanning = new AtomicBoolean();

    private Clock clock = Clock.systemUTC();

    // 固定延迟触发到期扫描，并用原子标记避免慢扫描重叠。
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
                        error -> log.error("扫描到期沙箱失败", error));
    }

    // 逐条处理到期沙箱，单个失败不阻断后续记录。
    Mono<Void> scan() {
        return store
                .listDue(clock.instant(), BATCH_SIZE)
                .concatMap(row -> sandboxes
                        .expireDue(row)
                        .doOnError(error -> log.warn(
                                "处理到期沙箱失败：sandbox={} error={}",
                                row.id(),
                                error.getClass().getSimpleName()))
                        .onErrorResume(error -> Mono.empty()))
                .then();
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }
}
