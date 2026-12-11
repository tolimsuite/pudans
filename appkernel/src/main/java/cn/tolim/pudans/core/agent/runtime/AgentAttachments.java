package cn.tolim.pudans.core.agent.runtime;

import cn.tolim.pudans.contract.creation.Asset;
import cn.tolim.pudans.core.storage.StorageTransfer;
import dev.langchain4j.data.document.BlankDocumentException;
import dev.langchain4j.data.document.DocumentParser;
import dev.langchain4j.data.document.parser.apache.pdfbox.ApachePdfBoxDocumentParser;
import dev.langchain4j.data.document.parser.apache.poi.ApachePoiDocumentParser;
import dev.langchain4j.data.message.ImageContent;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

@Slf4j
@Component
@RequiredArgsConstructor
public class AgentAttachments {

    static final int MAX_TEXT_CHARS_PER_FILE = 20_000;

    static final int MAX_TOTAL_TEXT_CHARS = 50_000;

    static final int MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;

    static final int MAX_IMAGE_BYTES = 10 * 1024 * 1024;

    static final int MAX_IMAGES = 6;

    private static final String IMAGE_KIND = "image";

    private static final String NO_TEXT = "（没有可读取的文本内容。）";

    private static final String READ_FAILED = "（内容读取失败。）";

    private static final Set<String> TEXT_EXTENSIONS = Set.of(
            "txt", "md", "markdown", "csv", "tsv", "json", "xml", "yaml", "yml", "log", "html", "htm");

    private static final Set<String> OFFICE_EXTENSIONS = Set.of(
            "doc", "docx", "xls", "xlsx", "ppt", "pptx");

    private static final List<String> OFFICE_CONTENT_TYPES = List.of(
            "application/vnd.openxmlformats-officedocument",
            "application/vnd.ms-",
            "application/msword");

    private static final DocumentParser PDF_PARSER = new ApachePdfBoxDocumentParser();

    private static final DocumentParser OFFICE_PARSER = new ApachePoiDocumentParser();

    private final StorageTransfer storageTransfer;

    // 逐份串行读取附件，避免大文件同时占用内存。
    public Mono<List<AgentAttachment>> read(List<Asset> assets) {
        if (assets == null || assets.isEmpty()) {
            return Mono.just(List.of());
        }
        var remaining = new AtomicInteger(MAX_TOTAL_TEXT_CHARS);
        return Flux.fromIterable(assets)
                .concatMap(asset -> readOne(asset, remaining))
                .collectList();
    }

    // 图片单独交给运行时按模型视觉能力处理，其余附件在这里提取文本。
    private Mono<AgentAttachment> readOne(Asset asset, AtomicInteger remaining) {
        if (IMAGE_KIND.equals(asset.kind())
                || (asset.contentType() != null && asset.contentType().startsWith("image/"))) {
            return Mono.just(attachment(asset, null));
        }
        var budget = Math.min(MAX_TEXT_CHARS_PER_FILE, remaining.get());
        if (budget <= 0) {
            return Mono.just(attachment(asset, "（本轮附件内容已达到读取上限，未读取该文件。）"));
        }
        return storageTransfer
                .readBytes(asset.storageFileId(), MAX_DOCUMENT_BYTES)
                .flatMap(bytes -> Mono.fromCallable(() -> extract(asset, bytes, budget))
                        .subscribeOn(Schedulers.boundedElastic()))
                .map(text -> {
                    remaining.addAndGet(-text.length());
                    return attachment(asset, text);
                })
                .onErrorResume(error -> {
                    log.warn(
                            "读取对话附件内容失败：asset={} name={}",
                            asset.id(),
                            asset.name(),
                            error);
                    return Mono.just(attachment(asset, READ_FAILED));
                });
    }

    // 按扩展名与内容类型选择解析器，未知类型给出明确说明而不是静默忽略。
    private static String extract(Asset asset, byte[] bytes, int budget) {
        var extension = extension(asset.name());
        var contentType = contentType(asset);
        if ("pdf".equals(extension) || "application/pdf".equals(contentType)) {
            return document(PDF_PARSER, bytes, budget);
        }
        if (OFFICE_EXTENSIONS.contains(extension)
                || OFFICE_CONTENT_TYPES.stream().anyMatch(contentType::startsWith)) {
            return document(OFFICE_PARSER, bytes, budget);
        }
        if (contentType.startsWith("text/") || TEXT_EXTENSIONS.contains(extension)) {
            return text(new String(bytes, StandardCharsets.UTF_8), budget);
        }
        return "（暂不支持读取该类型的附件内容。）";
    }

    private static String document(DocumentParser parser, byte[] bytes, int budget) {
        try {
            return text(parser.parse(new ByteArrayInputStream(bytes)).text(), budget);
        } catch (BlankDocumentException error) {
            return NO_TEXT;
        }
    }

    private static String text(String value, int budget) {
        var text = value == null ? "" : value.replace("\uFEFF", "").trim();
        if (!StringUtils.hasText(text)) {
            return NO_TEXT;
        }
        return text.length() > budget
                ? text.substring(0, budget) + "\n……（内容过长，已截断）"
                : text;
    }

    // 读取图片字节并编码为 LangChain4j 多模态内容，失败的单张图片跳过。
    public Mono<List<ImageContent>> images(List<AgentAttachment> attachments) {
        return Flux.fromIterable(attachments)
                .filter(AgentAttachment::image)
                .take(MAX_IMAGES)
                .concatMap(this::image)
                .collectList();
    }

    private Mono<ImageContent> image(AgentAttachment attachment) {
        return storageTransfer
                .readBytes(attachment.storageFileId(), MAX_IMAGE_BYTES)
                .map(bytes -> new ImageContent(
                        Base64.getEncoder().encodeToString(bytes), attachment.contentType()))
                .onErrorResume(error -> {
                    log.warn(
                            "读取对话图片附件失败：asset={} name={}",
                            attachment.assetId(),
                            attachment.name(),
                            error);
                    return Mono.empty();
                });
    }

    private static AgentAttachment attachment(Asset asset, String text) {
        return new AgentAttachment(
                asset.id(),
                StringUtils.hasText(asset.name()) ? asset.name().trim() : "未命名附件",
                asset.kind(),
                asset.contentType(),
                asset.storageFileId(),
                text);
    }

    private static String extension(String name) {
        if (!StringUtils.hasText(name)) {
            return "";
        }
        var index = name.lastIndexOf('.');
        return index < 0 || index == name.length() - 1
                ? ""
                : name.substring(index + 1).toLowerCase(Locale.ROOT);
    }

    private static String contentType(Asset asset) {
        if (!StringUtils.hasText(asset.contentType())) {
            return "";
        }
        var separator = asset.contentType().indexOf(';');
        return (separator < 0 ? asset.contentType() : asset.contentType().substring(0, separator))
                .trim()
                .toLowerCase(Locale.ROOT);
    }
}
