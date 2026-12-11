package cn.tolim.pudans.core.agent.runtime;

import cn.tolim.pudans.contract.agent.dto.DocumentGenerateRequest;
import cn.tolim.pudans.contract.agent.dto.DocumentGenerateResult;
import cn.tolim.pudans.contract.creation.Asset;
import cn.tolim.pudans.contract.creation.dto.AssetRegisterRequest;
import cn.tolim.pudans.core.creation.archive.Assets;
import cn.tolim.pudans.core.storage.StorageTransfer;
import cn.tolim.pudans.core.storage.upload.StorageWriteRequest;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.r2dbc.agent.AgentMessageEntity;
import cn.tolim.pudans.infra.r2dbc.agent.AgentRuntimeStore;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import dev.langchain4j.data.message.SystemMessage;
import dev.langchain4j.data.message.UserMessage;
import dev.langchain4j.model.chat.request.ChatRequest;
import dev.langchain4j.model.chat.response.CompleteResponse;
import dev.langchain4j.model.chat.response.PartialResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeoutException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.buffer.DefaultDataBufferFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import reactor.adapter.JdkFlowAdapter;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Slf4j
@Service
@RequiredArgsConstructor
public class Documents {

    private static final String SYSTEM_PROMPT = "你是 Pudans 文档助手。根据用户要求直接输出完整、结构化的 Markdown 文档；"
            + "合理使用标题、列表和表格组织内容，不要输出与文档无关的解释或寒暄。";

    private static final int MAX_PROMPT_CHARS = 4_000;

    private static final int TITLE_LIMIT = 40;

    private static final Duration GENERATE_TIMEOUT = Duration.ofSeconds(120);

    private static final String MODULE = "creation";

    private static final String ORIGIN_PATH = "documents";

    private static final String CONTENT_TYPE = "text/markdown";

    private static final String ASSET_KIND = "document";

    private static final String ASSET_SOURCE = "creation";

    private static final DateTimeFormatter FILE_STAMP =
            DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss").withZone(ZoneId.systemDefault());

    private final AgentModelRouteResolver routes;

    private final AgentChatModelFactory models;

    private final StorageTransfer storage;

    private final Assets assets;

    private final AgentSessions sessions;

    private final AgentRuntimeStore records;

    // 用对话模型生成 Markdown 文档并登记为可下载资产。
    public Mono<DocumentGenerateResult> generate(RequestIdentity identity, DocumentGenerateRequest request) {
        var prompt = request == null ? null : request.prompt();
        if (!StringUtils.hasText(prompt)) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST, "document-prompt-required", "文档描述不能为空。"));
        }
        var trimmedPrompt = prompt.trim();
        if (trimmedPrompt.length() > MAX_PROMPT_CHARS) {
            return Mono.error(new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "document-prompt-too-long",
                    "文档描述不能超过 " + MAX_PROMPT_CHARS + " 个字符。"));
        }
        var title = documentTitle(request.title(), trimmedPrompt);
        var sessionId = request.sessionId();
        return requireSession(identity, sessionId)
                .then(Mono.defer(() -> routes.resolve(identity.workspaceId(), request.modelId())
                        .flatMap(route -> write(route, trimmedPrompt)
                                .flatMap(content -> persist(identity, trimmedPrompt, title, content)))))
                .flatMap(result -> record(identity, sessionId, title, result));
    }

    // 指定会话时必须确认归属，避免把生成结果写入他人会话。
    private Mono<Void> requireSession(RequestIdentity identity, UUID sessionId) {
        return sessionId == null ? Mono.empty() : sessions.require(identity, sessionId).then();
    }

    // 会话内生成结果以带附件的助手消息持久化，刷新后仍可回看与下载。
    private Mono<DocumentGenerateResult> record(
            RequestIdentity identity, UUID sessionId, String title, DocumentGenerateResult result) {
        if (sessionId == null) {
            return Mono.just(result);
        }
        var now = OffsetDateTime.now(ZoneOffset.UTC);
        var content = new LinkedHashMap<String, Object>();
        content.put("type", "text");
        content.put("text", "已生成云文档「" + title + "」。");
        var message = AgentMessageEntity.assistantMessage(
                sessionId,
                null,
                content,
                List.of(UUID.fromString(result.assetId())),
                List.of(),
                Map.of(),
                now);
        return records
                .insertMessage(message)
                .then(sessions.touch(identity, sessionId, now.toInstant()))
                .thenReturn(result);
    }

    // 收集流式响应后以最终消息为准，缺失时回退增量拼接内容。
    private Mono<String> write(AgentModelRoute route, String prompt) {
        var model = models.create(route);
        var chatRequest = ChatRequest.builder()
                .messages(SystemMessage.from(SYSTEM_PROMPT), UserMessage.from(prompt))
                .build();
        var partial = new StringBuilder();
        return JdkFlowAdapter.flowPublisherToFlux(model.chat(chatRequest))
                .timeout(GENERATE_TIMEOUT)
                .onErrorMap(
                        TimeoutException.class,
                        error -> new ApiException(
                                HttpStatus.GATEWAY_TIMEOUT,
                                "document-generate-timeout",
                                "文档生成超时。",
                                error))
                .doOnNext(event -> {
                    if (event instanceof PartialResponse delta && StringUtils.hasText(delta.text())) {
                        partial.append(delta.text());
                    }
                })
                .ofType(CompleteResponse.class)
                .next()
                .map(complete -> completedText(complete))
                .switchIfEmpty(Mono.fromSupplier(() -> requireContent(partial.toString())));
    }

    private static String completedText(CompleteResponse complete) {
        var response = complete.chatResponse();
        var text = response == null || response.aiMessage() == null
                ? null
                : response.aiMessage().text();
        return requireContent(StringUtils.hasText(text) ? text : "");
    }

    private static String requireContent(String content) {
        if (!StringUtils.hasText(content)) {
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY, "document-generate-empty", "模型未返回文档内容。");
        }
        return content;
    }

    // 文件写入默认存储策略后登记为文档资产。
    private Mono<DocumentGenerateResult> persist(
            RequestIdentity identity, String prompt, String title, String content) {
        var bytes = content.getBytes(StandardCharsets.UTF_8);
        var attributes = new LinkedHashMap<String, String>();
        attributes.put("mediaType", ASSET_KIND);
        if (StringUtils.hasText(prompt)) {
            attributes.put("documentPrompt", prompt);
        }
        var write = new StorageWriteRequest(
                "",
                identity.ownerId(),
                MODULE,
                ORIGIN_PATH,
                fileName(title),
                CONTENT_TYPE,
                bytes.length,
                Map.copyOf(attributes),
                Flux.just(new DefaultDataBufferFactory().wrap(bytes)),
                false);
        return storage
                .upload(write)
                .flatMap(file -> assets.register(
                        new AssetRegisterRequest(
                                file.getMetadata().getName(),
                                ASSET_KIND,
                                ASSET_SOURCE,
                                null,
                                null,
                                title,
                                null,
                                prompt,
                                Map.of("document", true),
                                CONTENT_TYPE,
                                (long) bytes.length,
                                null,
                                null,
                                null,
                                null,
                                Map.of()),
                        identity))
                .map(asset -> result(asset, bytes.length));
    }

    private static DocumentGenerateResult result(Asset asset, int size) {
        return new DocumentGenerateResult(
                asset.id().toString(), asset.storageFileId(), asset.name(), size, CONTENT_TYPE);
    }

    private static String documentTitle(String title, String prompt) {
        var value = StringUtils.hasText(title) ? title.trim() : firstLine(prompt);
        if (value.length() > TITLE_LIMIT) {
            value = value.substring(0, TITLE_LIMIT);
        }
        return value;
    }

    private static String firstLine(String prompt) {
        var sentence = prompt.split("[。！？!?；;\\n]")[0].trim();
        return StringUtils.hasText(sentence) ? sentence : "新文档";
    }

    private static String fileName(String title) {
        var base = title.replaceAll("[\\\\/:*?\"<>|\\s]+", "-");
        if (!StringUtils.hasText(base)) {
            base = "document";
        }
        return base.toLowerCase(Locale.ROOT).endsWith(".md")
                ? base
                : base + "-" + FILE_STAMP.format(Instant.now()) + ".md";
    }
}
