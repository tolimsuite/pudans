package cn.tolim.pudans.core.agent.runtime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.agent.dto.DocumentGenerateRequest;
import cn.tolim.pudans.contract.creation.Asset;
import cn.tolim.pudans.contract.creation.dto.AssetRegisterRequest;
import cn.tolim.pudans.contract.storage.StorageFile;
import cn.tolim.pudans.core.creation.archive.Assets;
import cn.tolim.pudans.core.storage.StorageTransfer;
import cn.tolim.pudans.core.storage.upload.StorageWriteRequest;
import cn.tolim.pudans.extension.contract.Metadata;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import dev.langchain4j.data.message.AiMessage;
import dev.langchain4j.model.chat.StreamingChatModel;
import dev.langchain4j.model.chat.request.ChatRequest;
import dev.langchain4j.model.chat.response.ChatModelStreamingEvent;
import dev.langchain4j.model.chat.response.ChatResponse;
import dev.langchain4j.model.chat.response.CompleteResponse;
import dev.langchain4j.model.chat.response.PartialResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Flow;
import java.util.concurrent.SubmissionPublisher;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.buffer.DataBufferUtils;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class DocumentsTest {

    private static final RequestIdentity OWNER = new RequestIdentity("alice", "workspace-a");

    private static final String MODEL_TEXT = "# 产品需求文档\n\n- 背景与目标";

    @Mock
    AgentModelRouteResolver routes;

    @Mock
    AgentChatModelFactory models;

    @Mock
    StorageTransfer storage;

    @Mock
    Assets assets;

    private Documents documents;

    private AgentModelRoute route;

    @BeforeEach
    void setUp() {
        documents = new Documents(routes, models, storage, assets);
        route = route();
    }

    @Test
    void generatesMarkdownDocumentAndRegistersAnAsset() {
        when(routes.resolve("workspace-a", null)).thenReturn(Mono.just(route));
        when(models.create(route)).thenReturn(new DocumentModel(MODEL_TEXT));
        when(storage.upload(any())).thenReturn(Mono.just(storageFile("file-1")));
        when(assets.register(any(), eq(OWNER))).thenAnswer(invocation -> {
            var request = invocation.getArgument(0, AssetRegisterRequest.class);
            return Mono.just(asset(request.name()));
        });

        var result = documents
                .generate(OWNER, new DocumentGenerateRequest("帮我写一份产品需求文档", "需求清单", null))
                .block();

        assertThat(result).isNotNull();
        assertThat(result.storageFileId()).isEqualTo("file-1");
        assertThat(result.name()).isEqualTo("需求清单");
        assertThat(result.contentType()).isEqualTo("text/markdown");

        var writeCaptor = ArgumentCaptor.forClass(StorageWriteRequest.class);
        verify(storage).upload(writeCaptor.capture());
        var write = writeCaptor.getValue();
        assertThat(write.originalName()).endsWith(".md");
        assertThat(write.contentType()).isEqualTo("text/markdown");
        var body = DataBufferUtils.join(write.body()).block();
        assertThat(body).isNotNull();
        assertThat(body.toString(StandardCharsets.UTF_8)).isEqualTo(MODEL_TEXT);
        DataBufferUtils.release(body);

        var registerCaptor = ArgumentCaptor.forClass(AssetRegisterRequest.class);
        verify(assets).register(registerCaptor.capture(), eq(OWNER));
        var registered = registerCaptor.getValue();
        assertThat(registered.storageFileId()).isEqualTo("file-1");
        assertThat(registered.kind()).isEqualTo("document");
        assertThat(registered.source()).isEqualTo("creation");
        assertThat(registered.contentType()).isEqualTo("text/markdown");
        assertThat(registered.prompt()).isEqualTo("帮我写一份产品需求文档");
    }

    @Test
    void rejectsBlankPrompt() {
        StepVerifier.create(documents.generate(OWNER, new DocumentGenerateRequest("  ", null, null)))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode()).isEqualTo("document-prompt-required");
                })
                .verify();
    }

    @Test
    void failsWhenTheModelReturnsNothing() {
        when(routes.resolve("workspace-a", null)).thenReturn(Mono.just(route));
        when(models.create(route)).thenReturn(new DocumentModel(""));

        StepVerifier.create(documents.generate(
                        OWNER, new DocumentGenerateRequest("写一份周报", null, null)))
                .expectErrorSatisfies(error -> {
                    assertThat(error).isInstanceOf(ApiException.class);
                    assertThat(((ApiException) error).getCode()).isEqualTo("document-generate-empty");
                })
                .verify();
    }

    private static AgentModelRoute route() {
        var modelId = UUID.randomUUID();
        var channelId = UUID.randomUUID();
        var model = new cn.tolim.pudans.contract.ai.AiModel(
                modelId,
                "minimax/MiniMax-M3.1-Flash",
                "MiniMax M3.1 Flash",
                null,
                Map.of(),
                1_000_000,
                8_192,
                Map.of(),
                "active",
                null,
                null);
        var channelModel = new cn.tolim.pudans.contract.ai.AiChannelModel(
                UUID.randomUUID(),
                channelId,
                modelId,
                "MiniMax-M3.1-Flash",
                1,
                100,
                true,
                Map.of(),
                Map.of(),
                null,
                null);
        var channel = new cn.tolim.pudans.contract.ai.AiChannel(
                channelId,
                "workspace-a",
                "minimax",
                "messages",
                "https://api.minimax.cn",
                null,
                true,
                Map.of(),
                "active",
                30_000,
                10,
                100,
                null,
                Map.of(),
                null,
                null);
        return new AgentModelRoute(model, channelModel, channel, Map.of("apiKey", "secret"));
    }

    private static StorageFile storageFile(String name) {
        var file = new StorageFile();
        var metadata = new Metadata();
        metadata.setName(name);
        file.setMetadata(metadata);
        return file;
    }

    private static Asset asset(String name) {
        var now = Instant.now();
        return new Asset(
                UUID.randomUUID(),
                OWNER.ownerId(),
                OWNER.workspaceId(),
                "document",
                "creation",
                "file-1",
                null,
                null,
                name,
                null,
                null,
                Map.of(),
                "text/markdown",
                128L,
                null,
                null,
                null,
                List.of(),
                Map.of(),
                "active",
                now,
                now);
    }

    private static final class DocumentModel implements StreamingChatModel {

        private final String text;

        private DocumentModel(String text) {
            this.text = text;
        }

        @Override
        public Flow.Publisher<ChatModelStreamingEvent> doChat(ChatRequest request) {
            if (text.isEmpty()) {
                return publisher();
            }

            return publisher(
                    new PartialResponse(text),
                    new CompleteResponse(ChatResponse.builder()
                            .aiMessage(AiMessage.from(text))
                            .build()));
        }
    }

    private static Flow.Publisher<ChatModelStreamingEvent> publisher(ChatModelStreamingEvent... events) {
        return subscriber -> {
            var publisher = new SubmissionPublisher<ChatModelStreamingEvent>();
            publisher.subscribe(subscriber);
            for (var event : events) {
                publisher.submit(event);
            }
            publisher.close();
        };
    }
}
