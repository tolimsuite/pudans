package cn.tolim.pudans.core.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import cn.tolim.pudans.contract.storage.StoragePolicy;
import cn.tolim.pudans.contract.storage.StoragePolicyType;
import cn.tolim.pudans.infra.exception.ApiException;

class StoragePolicyPathGeneratorTest {

    private final StoragePolicyPathGenerator generator = new StoragePolicyPathGenerator();

    private final Instant now = Instant.parse("2026-01-02T03:04:05Z");

    @Test
    void rendersOwnerPathAndOriginName() {
        var policy = policy("uploads/{uid}/{path}", "{randomkey8}_{originname}");

        var key = generator.generate(
                policy, new StoragePathContext("alice", "chat/2026", "report.pdf", now));

        assertThat(key).startsWith("uploads/alice/chat/2026/");
        assertThat(key).endsWith("_report.pdf");
        var fileName = key.substring(key.lastIndexOf('/') + 1);
        assertThat(fileName).hasSize(8 + 1 + "report.pdf".length());
    }

    // 本地文件系统单个路径段不能超过 255 字节，中文按 UTF-8 字节计算。
    @Test
    void rejectsMultibyteNamesThatExceedTheLocalSegmentLimit() {
        var policy = policy("uploads", "{randomkey8}_{originname}");
        var originalName = "粉护垫".repeat(43) + ".png";

        assertThatThrownBy(() -> generator.generate(
                        policy, new StoragePathContext(null, "", originalName, now)))
                .isInstanceOf(ApiException.class)
                .satisfies(error -> {
                    var exception = (ApiException) error;
                    assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(exception.getCode()).isEqualTo("storage-file-name-too-long");
                    assertThat(exception.getReason()).isEqualTo("文件名过长。");
                });
    }

    // 对象存储键不受本地文件系统路径段长度限制。
    @Test
    void allowsMultibyteNamesBeyondTheLocalLimitForObjectStorage() {
        var policy = policy("uploads", "{randomkey8}_{originname}");
        policy.getSpec().setType(StoragePolicyType.S3);
        var originalName = "粉护垫".repeat(43) + ".png";

        var key = generator.generate(
                policy, new StoragePathContext(null, "", originalName, now));

        assertThat(key).endsWith("_" + originalName);
    }

    @Test
    void keepsShortMultibyteNamesForLocalStorage() {
        var policy = policy("uploads", "{originname}");

        var key = generator.generate(
                policy, new StoragePathContext(null, "", "粉护垫.png", now));

        assertThat(key).isEqualTo("uploads/粉护垫.png");
    }

    @Test
    void sanitizesOriginNameAndPath() {
        var policy = policy("uploads/{path}", "{originname}");

        var key = generator.generate(
                policy, new StoragePathContext(null, "/chat/../secret", "../evil.txt", now));

        assertThat(key).isEqualTo("uploads/chat/secret/.._evil.txt");
    }

    @Test
    void rendersDateVariables() {
        var policy = policy("uploads/{date}", "{year}-{month}-{day}_{randomkey8}_{originname}");

        var key = generator.generate(policy, new StoragePathContext(null, "", "a.txt", now));

        assertThat(key).startsWith("uploads/2026");
        assertThat(key).contains("2026-01-02_");
    }

    @Test
    void validatesUnknownVariables() {
        var errors = generator.validateRules("{unknown}/{path}", "{randomkey8}_{originname}");

        assertThat(errors).anyMatch(error -> error.contains("{unknown}"));
    }

    @Test
    void rejectsPathVariableInFileNameRule() {
        var errors = generator.validateRules("uploads/{path}", "{path}_{originname}");

        assertThat(errors).anyMatch(error -> error.contains("{path}"));
    }

    @Test
    void requiresAUniqueVariable() {
        var errors = generator.validateRules("uploads/{path}", "{originname}");

        assertThat(errors).anyMatch(error -> error.contains("随机变量"));
    }

    @Test
    void rejectsParentSegments() {
        var errors = generator.validateRules("uploads/../{path}", "{randomkey8}_{originname}");

        assertThat(errors).anyMatch(error -> error.contains("上级目录"));
    }

    @Test
    void preservesDollarSignsInFileNames() {
        var policy = policy("uploads/{path}", "{randomkey8}_{originname}");

        var key = generator.generate(
                policy, new StoragePathContext(null, "", "Report$2024.pdf", now));

        assertThat(key).endsWith("_Report$2024.pdf");
    }

    @Test
    void rendersEpochNanoseconds() {
        var policy = policy("uploads", "{timestamp_nano}");

        var key = generator.generate(policy, new StoragePathContext(null, "", "a.txt", now));

        var expected = now.getEpochSecond() * 1_000_000_000L + now.getNano();
        assertThat(key).isEqualTo("uploads/" + expected);
    }

    // 扩展名中的分隔符和控制字符不能进入存储键。
    @Test
    void sanitizesExtensionVariable() {
        var policy = policy("uploads", "{randomkey8}{ext}");

        var key = generator.generate(
                policy, new StoragePathContext(null, "", "report.\u0000/evil", now));

        assertThat(key).startsWith("uploads/");
        assertThat(key).doesNotContain("/evil").doesNotContain("\u0000");
    }

    @Test
    void keepsTimestampKeysUniqueWithinTheSameSecond() {
        var policy = policy("uploads", "{timestamp}_{originname}");
        var later = now.plusMillis(1);

        var first = generator.generate(policy, new StoragePathContext(null, "", "a.txt", now));
        var second = generator.generate(policy, new StoragePathContext(null, "", "a.txt", later));

        assertThat(later.getEpochSecond()).isEqualTo(now.getEpochSecond());
        assertThat(first).isNotEqualTo(second);
    }

    @Test
    void rejectsRulesThatOnlyUseRandomNumbers() {
        var errors = generator.validateRules("uploads/{path}", "{randomnum2}_{originname}");

        assertThat(errors).anyMatch(error -> error.contains("随机变量"));
    }

    private static StoragePolicy policy(String dir, String file) {
        var policy = new StoragePolicy();
        policy.getSpec().setDisplayName("test");
        policy.getSpec().setType(StoragePolicyType.LOCAL);
        policy.getSpec().setDirNameRule(dir);
        policy.getSpec().setFileNameRule(file);
        return policy;
    }
}
