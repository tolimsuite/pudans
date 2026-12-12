import type { AgentMessage, AgentRun, AgentRunEvent } from "@pudans-dev/api-client";
import type { AIMessageContent } from "@tdesign-react/chat";
import assert from "node:assert/strict";
import test from "node:test";

const runModule = import(new URL("./_conversation-run.ts", import.meta.url).href) as Promise<
    typeof import("./_conversation-run")
>;
const utilsModule = import(
    new URL("../components/conversation/conversation-utils.ts", import.meta.url).href
) as Promise<typeof import("../components/conversation/conversation-utils")>;

test("run.failed stops visible thinking, text and unfinished tools", async () => {
    const { applyConversationRunEvent, createConversationLiveRun } = await runModule;
    let current = createConversationLiveRun({ answerMode: "work", id: "run-1", sessionId: "session-1" } as AgentRun);

    current = applyConversationRunEvent(current, event("reasoning.delta", { blockId: "thinking-1", delta: "分析中" }));
    current = applyConversationRunEvent(current, event("message.start", { blockId: "text-1" }));
    current = applyConversationRunEvent(current, event("message.delta", { blockId: "text-1", delta: "部分回答" }));
    current = applyConversationRunEvent(
        current,
        event("tool.start", {
            input: "{}",
            startedAt: "2026-12-12T00:00:00Z",
            toolCallId: "call-active",
            toolName: "web_search",
        }),
    );
    current = applyConversationRunEvent(
        current,
        event("tool.approval_required", {
            approvalId: "approval-1",
            toolCall: { id: "call-pending", input: "{}", name: "web_fetch", state: "pending" },
        }),
    );
    current = applyConversationRunEvent(
        current,
        event("tool.start", { input: "{}", toolCallId: "call-complete", toolName: "web_search" }),
    );
    current = applyConversationRunEvent(
        current,
        event("tool.result", {
            result: "完成",
            state: "succeeded",
            toolCallId: "call-complete",
            toolName: "web_search",
        }),
    );
    current = applyConversationRunEvent(
        current,
        event("run.failed", {
            errorCode: "agent-input-sensitive",
            errorMessage: "模型服务判定本轮输入内容包含敏感内容，已停止生成。",
        }),
    );

    assert.equal(current.status, "error");
    assert.equal(current.errorMessage, "模型服务判定本轮输入内容包含敏感内容，已停止生成。");
    assert.deepEqual(thinking(current, "thinking-1"), {
        status: "stop",
        title: "思考已停止",
    });
    assert.equal(content(current, "text-1").status, "stop");
    assert.equal(toolExt(current, "call-active").state, "failed");
    assert.equal(toolExt(current, "call-pending").state, "failed");
    assert.equal(content(current, "tool-call-active").status, "stop");
    assert.equal(toolExt(current, "call-complete").state, "succeeded");
    assert.equal(content(current, "tool-call-complete").status, "complete");
    assert.equal(toolExt(current, "call-complete").error, undefined);
});

test("cancelled and failed run status both terminate thinking", async () => {
    const {
        applyConversationRunCancellation,
        applyConversationRunEvent,
        applyConversationRunStatus,
        createConversationLiveRun,
    } = await runModule;
    const started = applyConversationRunEvent(
        applyConversationRunEvent(
            createConversationLiveRun({ answerMode: "chat", id: "run-2", sessionId: "session-2" } as AgentRun),
            event("tool.start", { input: "{}", toolCallId: "call-cancelled", toolName: "web_search" }),
        ),
        event("reasoning.delta", { blockId: "thinking-2", delta: "分析中" }),
    );

    const cancelled = applyConversationRunEvent(started, event("run.cancelled", {}));
    assert.equal(cancelled.status, "stop");
    assert.deepEqual(thinking(cancelled, "thinking-2"), {
        status: "stop",
        title: "思考已停止",
    });
    assert.equal(toolExt(cancelled, "call-cancelled").state, "failed");

    const manuallyStopped = applyConversationRunCancellation(started);
    assert.equal(manuallyStopped.status, "stop");
    assert.equal(toolExt(manuallyStopped, "call-cancelled").state, "failed");

    const failed = applyConversationRunStatus(started, {
        errorCode: "agent-input-sensitive",
        errorMessage: "本轮输入包含敏感内容。",
        id: "run-2",
        sessionId: "session-2",
        status: "failed",
    } as AgentRun);
    assert.equal(failed.status, "error");
    assert.deepEqual(thinking(failed, "thinking-2"), {
        status: "stop",
        title: "思考已停止",
    });
});

test("history mapping never restores streaming states", async () => {
    const { conversationMessageFromAgent } = await utilsModule;
    const message = {
        assetIds: [],
        content: {
            text: "部分回答",
            thinking: { text: "历史思考", title: "正在思考" },
            type: "text",
        },
        id: "message-1",
        role: "assistant",
        sessionId: "session-1",
        toolCalls: [{ ext: { state: "succeeded" }, result: "完成", toolCallId: "call-1", toolCallName: "web_search" }],
        usage: {},
    } as unknown as AgentMessage;

    const mapped = conversationMessageFromAgent(message);
    const mappedThinking = mapped.contents.find((item) => item.type === "thinking");
    const mappedTool = mapped.contents.find((item) => item.type === "toolcall");

    assert.equal(mapped.status, "complete");
    assert.equal(mappedThinking?.status, "complete");
    assert.equal(mappedThinking?.type === "thinking" ? mappedThinking.data.title : undefined, "已完成思考");
    assert.equal(mappedTool?.status, "complete");
    assert.ok(mapped.contents.every((item) => item.status !== "streaming" && item.status !== "pending"));
});

function event(type: string, data: unknown): AgentRunEvent {
    return { data, type } as AgentRunEvent;
}

function content(current: { contents: AIMessageContent[] }, id: string): AIMessageContent {
    const found = current.contents.find((item) => item.id === id);
    assert.ok(found, `missing content ${id}`);
    return found;
}

function thinking(current: { contents: AIMessageContent[] }, id: string): { status: string; title: string } {
    const found = content(current, id);
    assert.equal(found.type, "thinking");
    return {
        status: found.status ?? "",
        title: found.type === "thinking" ? (found.data.title ?? "") : "",
    };
}

function toolExt(current: { contents: AIMessageContent[] }, toolCallId: string): Record<string, unknown> {
    const found = current.contents.find((item) => item.type === "toolcall" && item.data.toolCallId === toolCallId);
    assert.ok(found);
    return (found.ext ?? {}) as Record<string, unknown>;
}
