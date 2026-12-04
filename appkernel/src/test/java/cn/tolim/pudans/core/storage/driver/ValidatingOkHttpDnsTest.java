package cn.tolim.pudans.core.storage.driver;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.List;
import org.junit.jupiter.api.Test;
import cn.tolim.pudans.contract.storage.StoragePolicyType;
import okhttp3.Dns;

class ValidatingOkHttpDnsTest {

    private static final Dns INTERNAL_DNS = hostname -> List.of(InetAddress.getByName("10.0.0.8"));

    @Test
    void allowsOfficialObsHostsResolvingToInternalAddresses() {
        var dns = new ValidatingOkHttpDns(StoragePolicyType.OBS, INTERNAL_DNS);

        assertThatCode(() -> dns.lookup("obs.cn-north-4.myhuaweicloud.com"))
                .doesNotThrowAnyException();
    }

    @Test
    void rejectsCustomHostsResolvingToInternalAddresses() {
        var dns = new ValidatingOkHttpDns(StoragePolicyType.OBS, INTERNAL_DNS);

        assertThatThrownBy(() -> dns.lookup("storage.example.com"))
                .isInstanceOf(UnknownHostException.class);
    }
}
