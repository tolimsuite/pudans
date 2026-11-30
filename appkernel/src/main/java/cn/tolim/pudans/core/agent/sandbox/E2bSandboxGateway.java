package cn.tolim.pudans.core.agent.sandbox;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

@Component
public class E2bSandboxGateway extends AbstractSandboxGateway {

    private static final String PROVIDER = "e2b";

    @Autowired
    public E2bSandboxGateway(SandboxProperties properties) {
        this(properties, new E2bSandboxClient(properties));
    }

    E2bSandboxGateway(SandboxProperties properties, SandboxClient client) {
        super(properties, client);
    }

    @Override
    public String provider() {
        return PROVIDER;
    }

    @Override
    public boolean configured() {
        return properties.configured(PROVIDER);
    }

    @Override
    protected String configuredWorkspaceRoot() {
        return properties.defaultWorkspaceRoot(PROVIDER);
    }

    @Override
    protected String providerLabel() {
        return "E2B";
    }

    // 实时运行数走真实供应商查询，阻塞调用切到弹性线程池。
    @Override
    public Mono<Long> liveRunning() {
        if (!configured()) {
            return Mono.empty();
        }
        return Mono.fromCallable(client::runningCount).subscribeOn(Schedulers.boundedElastic());
    }
}
