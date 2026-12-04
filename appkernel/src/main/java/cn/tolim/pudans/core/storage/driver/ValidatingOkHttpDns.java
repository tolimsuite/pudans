package cn.tolim.pudans.core.storage.driver;

import cn.tolim.pudans.contract.storage.StoragePolicyType;
import cn.tolim.pudans.core.storage.StoragePolicyValidator;
import cn.tolim.pudans.core.webhook.OutboundRequestValidator;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.List;
import okhttp3.Dns;

// 在 OkHttp 解析结果上再次校验，阻止存储域名在连接期指向内网。
public final class ValidatingOkHttpDns implements Dns {

    private final StoragePolicyType type;

    private final Dns delegate;

    // 按存储类型保留官方域名的内网解析结果。
    public ValidatingOkHttpDns(StoragePolicyType type) {
        this(type, Dns.SYSTEM);
    }

    // 注入底层解析器便于测试连接期校验。
    ValidatingOkHttpDns(StoragePolicyType type, Dns delegate) {
        this.type = type;
        this.delegate = delegate;
    }

    // 保留系统解析结果，但拒绝任何不可路由地址。
    @Override
    public List<InetAddress> lookup(String hostname) throws UnknownHostException {
        var addresses = delegate.lookup(hostname);
        if (StoragePolicyValidator.allowsPrivateEndpoint(type, hostname)) {
            return addresses;
        }
        for (var address : addresses) {
            if (OutboundRequestValidator.isBlocked(address)) {
                throw new UnknownHostException("存储服务地址不可路由：" + hostname);
            }
        }
        return addresses;
    }
}
