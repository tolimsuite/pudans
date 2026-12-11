package cn.tolim.pudans.core.agent.runtime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.creation.Asset;
import cn.tolim.pudans.core.storage.StorageTransfer;
import dev.langchain4j.data.message.ImageContent;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class AgentAttachmentsTest {

    @Mock
    StorageTransfer storageTransfer;

    private AgentAttachments attachments;

    @BeforeEach
    void setUp() {
        attachments = new AgentAttachments(storageTransfer);
    }

    @Test
    void extractsTextFromPlainFiles() {
        var asset = asset(UUID.randomUUID(), "document", "text/markdown", "notes.md", "file-1");
        when(storageTransfer.readBytes("file-1", AgentAttachments.MAX_DOCUMENT_BYTES))
                .thenReturn(Mono.just("# 标题\n正文内容".getBytes(StandardCharsets.UTF_8)));

        StepVerifier.create(attachments.read(List.of(asset)))
                .assertNext(result -> {
                    assertThat(result).hasSize(1);
                    assertThat(result.getFirst().text()).contains("标题").contains("正文内容");
                    assertThat(result.getFirst().image()).isFalse();
                })
                .verifyComplete();
    }

    @Test
    void truncatesTextBeyondThePerFileBudget() {
        var asset = asset(UUID.randomUUID(), "document", "text/plain", "long.txt", "file-2");
        var content = "a".repeat(AgentAttachments.MAX_TEXT_CHARS_PER_FILE + 500);
        when(storageTransfer.readBytes("file-2", AgentAttachments.MAX_DOCUMENT_BYTES))
                .thenReturn(Mono.just(content.getBytes(StandardCharsets.UTF_8)));

        StepVerifier.create(attachments.read(List.of(asset)))
                .assertNext(result -> {
                    var text = result.getFirst().text();
                    assertThat(text).endsWith("）").contains("已截断");
                    assertThat(text.length())
                            .isLessThan(content.length())
                            .isGreaterThan(AgentAttachments.MAX_TEXT_CHARS_PER_FILE);
                })
                .verifyComplete();
    }

    @Test
    void explainsUnsupportedFileTypesInsteadOfIgnoringThem() {
        var asset = asset(UUID.randomUUID(), "other", "application/zip", "bundle.zip", "file-3");
        when(storageTransfer.readBytes("file-3", AgentAttachments.MAX_DOCUMENT_BYTES))
                .thenReturn(Mono.just(new byte[] {1, 2, 3}));

        StepVerifier.create(attachments.read(List.of(asset)))
                .assertNext(result -> assertThat(result.getFirst().text())
                        .contains("暂不支持读取"))
                .verifyComplete();
    }

    @Test
    void keepsImagesAsDescriptorsWithoutReadingContent() {
        var asset = asset(UUID.randomUUID(), "image", "image/png", "photo.png", "file-4");

        StepVerifier.create(attachments.read(List.of(asset)))
                .assertNext(result -> {
                    assertThat(result.getFirst().image()).isTrue();
                    assertThat(result.getFirst().text()).isNull();
                })
                .verifyComplete();

        verify(storageTransfer, never()).readBytes(any(), anyInt());
    }

    @Test
    void reportsContentReadFailuresWithoutFailingTheRun() {
        var asset = asset(UUID.randomUUID(), "document", "application/pdf", "report.pdf", "file-5");
        when(storageTransfer.readBytes("file-5", AgentAttachments.MAX_DOCUMENT_BYTES))
                .thenReturn(Mono.error(new IllegalStateException("storage unavailable")));

        StepVerifier.create(attachments.read(List.of(asset)))
                .assertNext(result -> assertThat(result.getFirst().text())
                        .isEqualTo("（内容读取失败。）"))
                .verifyComplete();
    }

    @Test
    void extractsTextFromRealPdfDocuments() throws Exception {
        var bytes = pdf("Pudans PDF content");
        var asset = asset(UUID.randomUUID(), "document", "application/pdf", "report.pdf", "file-6");
        when(storageTransfer.readBytes("file-6", AgentAttachments.MAX_DOCUMENT_BYTES))
                .thenReturn(Mono.just(bytes));

        StepVerifier.create(attachments.read(List.of(asset)))
                .assertNext(result -> assertThat(result.getFirst().text())
                        .contains("Pudans PDF content"))
                .verifyComplete();
    }

    @Test
    void extractsTextFromRealWordDocuments() throws Exception {
        var bytes = docx("Pudans 文档正文");
        var asset = asset(
                UUID.randomUUID(),
                "document",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "plan.docx",
                "file-7");
        when(storageTransfer.readBytes("file-7", AgentAttachments.MAX_DOCUMENT_BYTES))
                .thenReturn(Mono.just(bytes));

        StepVerifier.create(attachments.read(List.of(asset)))
                .assertNext(result -> assertThat(result.getFirst().text())
                        .contains("Pudans 文档正文"))
                .verifyComplete();
    }

    @Test
    void encodesImagesForMultimodalMessages() {
        var attachment = new AgentAttachment(
                UUID.randomUUID(), "photo.png", "image", "image/png", "image-1", null);
        var bytes = "image-bytes".getBytes(StandardCharsets.UTF_8);
        when(storageTransfer.readBytes("image-1", AgentAttachments.MAX_IMAGE_BYTES))
                .thenReturn(Mono.just(bytes));

        StepVerifier.create(attachments.images(List.of(attachment)))
                .assertNext(images -> {
                    assertThat(images).hasSize(1);
                    ImageContent image = images.getFirst();
                    assertThat(image.image().base64Data())
                            .isEqualTo(Base64.getEncoder().encodeToString(bytes));
                    assertThat(image.image().mimeType()).isEqualTo("image/png");
                })
                .verifyComplete();
    }

    @Test
    void skipsImagesWhoseContentCannotBeRead() {
        var readable = new AgentAttachment(
                UUID.randomUUID(), "a.png", "image", "image/png", "image-1", null);
        var failing = new AgentAttachment(
                UUID.randomUUID(), "b.png", "image", "image/png", "image-2", null);
        when(storageTransfer.readBytes("image-1", AgentAttachments.MAX_IMAGE_BYTES))
                .thenReturn(Mono.just(new byte[] {1}));
        when(storageTransfer.readBytes("image-2", AgentAttachments.MAX_IMAGE_BYTES))
                .thenReturn(Mono.error(new IllegalStateException("storage unavailable")));

        StepVerifier.create(attachments.images(List.of(readable, failing)))
                .assertNext(images -> assertThat(images).hasSize(1))
                .verifyComplete();
    }

    private static Asset asset(
            UUID id, String kind, String contentType, String name, String storageFileId) {
        var now = OffsetDateTime.now(ZoneOffset.UTC).toInstant();
        return new Asset(
                id,
                "alice",
                "workspace-a",
                kind,
                "chat",
                storageFileId,
                null,
                null,
                name,
                null,
                null,
                Map.of(),
                contentType,
                1024L,
                null,
                null,
                null,
                List.of(),
                Map.of(),
                "active",
                now,
                now);
    }

    private static byte[] pdf(String text) throws Exception {
        try (var document = new PDDocument()) {
            var page = new PDPage();
            document.addPage(page);
            try (var stream = new PDPageContentStream(document, page)) {
                stream.beginText();
                stream.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                stream.newLineAtOffset(72, 700);
                stream.showText(text);
                stream.endText();
            }
            var output = new ByteArrayOutputStream();
            document.save(output);
            return output.toByteArray();
        }
    }

    private static byte[] docx(String text) throws Exception {
        try (var document = new XWPFDocument()) {
            document.createParagraph().createRun().setText(text);
            var output = new ByteArrayOutputStream();
            document.write(output);
            return output.toByteArray();
        }
    }
}
