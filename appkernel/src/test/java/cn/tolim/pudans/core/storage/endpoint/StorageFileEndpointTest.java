package cn.tolim.pudans.core.storage.endpoint;

import static org.mockito.Mockito.when;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import java.time.Instant;
import java.util.Arrays;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.ReactiveSecurityContextHolder;
import org.springframework.test.web.reactive.server.WebTestClient;
import org.springframework.web.server.WebFilter;
import cn.tolim.pudans.core.rbac.BuiltinEntities;
import cn.tolim.pudans.contract.storage.StorageFile;
import cn.tolim.pudans.contract.storage.StorageFileState;
import cn.tolim.pudans.extension.contract.Metadata;
import cn.tolim.pudans.core.storage.StorageTransfer;
import cn.tolim.pudans.core.storage.download.DownloadUrl;
import cn.tolim.pudans.security.authorization.AuthorityUtils;
import reactor.core.publisher.Mono;

@ExtendWith(MockitoExtension.class)
class StorageFileEndpointTest {

    @Mock
    StorageTransfer storageTransfer;

    private StorageFileEndpoint endpoint;

    private WebTestClient client;

    @BeforeEach
    void setUp() {
        endpoint = new StorageFileEndpoint(storageTransfer);
        client = authenticatedClient("alice");
    }

    @Test
    void movesAFileToTheRecycleBin() {
        when(storageTransfer.trash("file-1")).thenReturn(Mono.just(file(StorageFileState.TRASHED)));

        client.post()
                .uri("/storagefiles/file-1/trash")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.spec.state")
                .isEqualTo("TRASHED");
    }

    @Test
    void restoresAFile() {
        when(storageTransfer.restore("file-1")).thenReturn(Mono.just(file(StorageFileState.ACTIVE)));

        client.post()
                .uri("/storagefiles/file-1/restore")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.spec.state")
                .isEqualTo("ACTIVE");
    }

    @Test
    void purgesAFile() {
        when(storageTransfer.purge("file-1")).thenReturn(Mono.empty());

        client.delete()
                .uri("/storagefiles/file-1/purge")
                .exchange()
                .expectStatus()
                .isNoContent();
    }

    @Test
    void createsADownloadUrl() {
        when(storageTransfer.getFile("file-1")).thenReturn(Mono.just(file("alice")));
        when(storageTransfer.downloadUrl("file-1", null))
                .thenReturn(Mono.just(new DownloadUrl(
                        "https://pudans.example.com/apis/api.pudans.tolim.cn/v1alpha1/storagefiles/file-1/content?token=token",
                        Instant.now().plusSeconds(300))));

        client.post()
                .uri("/storagefiles/file-1/download-url")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.url")
                .isEqualTo(
                        "https://pudans.example.com/apis/api.pudans.tolim.cn/v1alpha1/storagefiles/file-1/content?token=token");
    }

    @Test
    void rejectsAnotherUsersDownloadUrl() {
        when(storageTransfer.getFile("file-1")).thenReturn(Mono.just(file("bob")));

        client.post()
                .uri("/storagefiles/file-1/download-url")
                .exchange()
                .expectStatus()
                .isForbidden();

        verify(storageTransfer, never()).downloadUrl("file-1", null);
    }

    @Test
    void allowsSystemAdminToCreateADownloadUrl() {
        when(storageTransfer.getFile("file-1")).thenReturn(Mono.just(file("bob")));
        when(storageTransfer.downloadUrl("file-1", null))
                .thenReturn(Mono.just(new DownloadUrl(
                        "https://pudans.example.com/storagefiles/file-1/content?token=token",
                        Instant.now().plusSeconds(300))));

        authenticatedClient("admin", BuiltinEntities.SYSTEM_ADMIN_ROLE)
                .post()
                .uri("/storagefiles/file-1/download-url")
                .exchange()
                .expectStatus()
                .isOk();
    }

    @Test
    void allowsSuperRoleToCreateADownloadUrl() {
        when(storageTransfer.getFile("file-1")).thenReturn(Mono.just(file("bob")));
        when(storageTransfer.downloadUrl("file-1", null))
                .thenReturn(Mono.just(new DownloadUrl(
                        "https://pudans.example.com/storagefiles/file-1/content?token=token",
                        Instant.now().plusSeconds(300))));

        authenticatedClient("admin", AuthorityUtils.SUPER_ROLE_NAME)
                .post()
                .uri("/storagefiles/file-1/download-url")
                .exchange()
                .expectStatus()
                .isOk();
    }

    @Test
    void requiresAuthenticationForADownloadUrl() {
        WebTestClient.bindToRouterFunction(endpoint.endpoint())
                .build()
                .post()
                .uri("/storagefiles/file-1/download-url")
                .exchange()
                .expectStatus()
                .isUnauthorized();

        verify(storageTransfer, never()).getFile("file-1");
    }

    @Test
    void createsBatchDownloadUrlsForOwnedFiles() {
        when(storageTransfer.getFile("file-1")).thenReturn(Mono.just(file("alice")));
        when(storageTransfer.getFile("file-2")).thenReturn(Mono.just(file("alice")));
        when(storageTransfer.downloadUrl("file-1", null))
                .thenReturn(Mono.just(new DownloadUrl("https://example.test/file-1", Instant.parse("2026-12-12T12:00:00Z"))));
        when(storageTransfer.downloadUrl("file-2", null))
                .thenReturn(Mono.just(new DownloadUrl("https://example.test/file-2", Instant.parse("2026-12-12T12:00:00Z"))));

        client.post()
                .uri("/storagefiles/-/download-urls")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue("{\"fileIds\":[\"file-1\",\"file-2\"]}")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.urls.file-1.url")
                .isEqualTo("https://example.test/file-1")
                .jsonPath("$.urls.file-2.url")
                .isEqualTo("https://example.test/file-2");
    }

    @Test
    void omitsUnownedAndMissingFilesFromBatch() {
        when(storageTransfer.getFile("file-1")).thenReturn(Mono.just(file("bob")));
        when(storageTransfer.getFile("file-2")).thenReturn(Mono.empty());

        client.post()
                .uri("/storagefiles/-/download-urls")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue("{\"fileIds\":[\"file-1\",\"file-2\"]}")
                .exchange()
                .expectStatus()
                .isOk()
                .expectBody()
                .jsonPath("$.urls.file-1")
                .doesNotExist()
                .jsonPath("$.urls.file-2")
                .doesNotExist();

        verify(storageTransfer, never()).downloadUrl("file-1", null);
        verify(storageTransfer, never()).downloadUrl("file-2", null);
    }

    @Test
    void rejectsEmptyBatchFileIds() {
        client.post()
                .uri("/storagefiles/-/download-urls")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue("{\"fileIds\":[]}")
                .exchange()
                .expectStatus()
                .isBadRequest();

        verify(storageTransfer, never()).getFile(any());
    }

    @Test
    void rejectsOversizedBatchFileIds() {
        var ids = java.util.stream.IntStream.range(0, 101)
                .mapToObj(index -> "\"file-" + index + "\"")
                .collect(java.util.stream.Collectors.joining(","));

        client.post()
                .uri("/storagefiles/-/download-urls")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue("{\"fileIds\":[" + ids + "]}")
                .exchange()
                .expectStatus()
                .isBadRequest();

        verify(storageTransfer, never()).getFile(any());
    }

    @Test
    void requiresAuthenticationForBatchDownloadUrls() {
        WebTestClient.bindToRouterFunction(endpoint.endpoint())
                .build()
                .post()
                .uri("/storagefiles/-/download-urls")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue("{\"fileIds\":[\"file-1\"]}")
                .exchange()
                .expectStatus()
                .isUnauthorized();

        verify(storageTransfer, never()).getFile("file-1");
    }

    private static StorageFile file(StorageFileState state) {
        return file(state, "alice");
    }

    private static StorageFile file(String owner) {
        return file(StorageFileState.ACTIVE, owner);
    }

    private static StorageFile file(StorageFileState state, String owner) {
        var file = new StorageFile();
        var metadata = new Metadata();
        metadata.setName("file-1");
        file.setMetadata(metadata);
        file.getSpec().setState(state);
        file.getSpec().setOwner(owner);
        return file;
    }

    private WebTestClient authenticatedClient(String username, String... roles) {
        return WebTestClient.bindToRouterFunction(endpoint.endpoint())
                .webFilter(authenticatedAs(username, roles))
                .build();
    }

    private static WebFilter authenticatedAs(String username, String... roles) {
        var authorities = Arrays.stream(roles)
                .map(role -> new SimpleGrantedAuthority("ROLE_" + role))
                .toList();
        var authentication =
                UsernamePasswordAuthenticationToken.authenticated(username, "n/a", authorities);
        return (exchange, chain) -> chain.filter(exchange)
                .contextWrite(ReactiveSecurityContextHolder.withAuthentication(authentication));
    }
}
