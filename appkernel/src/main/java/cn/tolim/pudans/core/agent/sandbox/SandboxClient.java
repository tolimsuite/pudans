package cn.tolim.pudans.core.agent.sandbox;

public interface SandboxClient {

    SandboxSession create(String workspaceRoot, String template, String region);

    SandboxSession resume(String providerState);

    // 读取供应商实时运行中实例数，默认供应商不支持。
    default long runningCount() {
        throw new UnsupportedOperationException("供应商不支持实时沙箱计数。");
    }
}
