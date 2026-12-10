package cn.tolim.pudans.core.agent.tool;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.creation.GenerationTask;
import cn.tolim.pudans.contract.creation.dto.GenerationTaskQuote;
import cn.tolim.pudans.contract.creation.dto.GenerationTaskStartRequest;
import cn.tolim.pudans.contract.creation.dto.GenerationTaskSummary;
import cn.tolim.pudans.core.ai.quota.SandboxGenerationBudget;
import cn.tolim.pudans.core.creation.task.GenerationTasks;
import cn.tolim.pudans.infra.exception.ApiException;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class GenerateMediaToolTest {

    @Mock
    GenerationTasks tasks;

    @Mock
    SandboxGenerationBudget budget;

    @Test
    void declaresTheRealToolSchema() {
        var tool = new GenerateMediaTool(tasks, budget);

        assertThat(tool.specification().name()).isEqualTo(GenerateMediaTool.NAME);
        assertThat(tool.specification().parameters().required())
                .containsExactly("media_type", "model_id", "prompt");
    }

    @Test
    void createsARealTaskWithTheAgentRunIdentity() {
        var tool = new GenerateMediaTool(tasks, budget);
        var runId = UUID.randomUUID();
        var sessionId = UUID.randomUUID();
        var modelId = UUID.randomUUID();
        var roles = Set.of("role-a");
        var context = new AgentToolContext(runId, sessionId, "alice", "workspace-a", roles);
        var quote = quote(modelId);
        var summary = new GenerationTaskSummary(
                UUID.randomUUID(),
                "alice",
                null,
                "workspace-a",
                null,
                sessionId,
                "image",
                "text",
                modelId,
                null,
                "a prompt",
                GenerationTask.Status.QUEUED,
                false,
                List.of(),
                null,
                null,
                Instant.now(),
                null,
                null);
        when(tasks.quote(any(), any())).thenReturn(Mono.just(quote));
        when(budget.check(runId, quote.credits())).thenReturn(Mono.empty());
        when(tasks.start(any(), any(), any(), anyString()))
                .thenReturn(Mono.just(new GenerationTasks.StartResult(summary, true)));

        StepVerifier.create(tool.execute(
                        context,
                        Map.of(
                                "media_type", "image",
                                "model_id", modelId.toString(),
                                "prompt", "a prompt",
                                "settings", Map.of("size", "1024x1024"),
                                "input_asset_ids", List.of())))
                .assertNext(result -> assertThat(result)
                        .containsEntry("taskId", summary.id())
                        .containsEntry("status", "queued"))
                .verifyComplete();

        var identity = ArgumentCaptor.forClass(RequestIdentity.class);
        var capturedRoles = ArgumentCaptor.forClass(Collection.class);
        var request = ArgumentCaptor.forClass(GenerationTaskStartRequest.class);
        verify(budget).check(runId, quote.credits());
        verify(tasks).start(identity.capture(), capturedRoles.capture(), request.capture(), anyString());
        assertThat(identity.getValue())
                .isEqualTo(new RequestIdentity("alice", "workspace-a"));
        assertThat(capturedRoles.getValue()).containsExactly("role-a");
        assertThat(request.getValue())
                .satisfies(value -> {
                    assertThat(value.operation()).isEqualTo("text");
                    assertThat(value.quotaReservationId()).isNull();
                    assertThat(value.runId()).isEqualTo(runId);
                    assertThat(value.sessionId()).isEqualTo(sessionId);
                });
    }

    @Test
    void rejectsMissingRuntimeToolContext() {
        var tool = new GenerateMediaTool(tasks, budget);

        StepVerifier.create(tool.execute(
                        null,
                        Map.of(
                                "media_type", "image",
                                "model_id", UUID.randomUUID().toString(),
                                "prompt", "prompt")))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> assertThat(api.getCode())
                                .isEqualTo("agent-tool-context-missing")))
                .verify();

        verifyNoInteractions(tasks, budget);
    }

    @Test
    void rejectsARequestThatExceedsTheSandboxRunBudgetWithoutStartingATask() {
        var tool = new GenerateMediaTool(tasks, budget);
        var runId = UUID.randomUUID();
        var modelId = UUID.randomUUID();
        var context = new AgentToolContext(
                runId, UUID.randomUUID(), "alice", "workspace-a", Set.of());
        var quote = quote(modelId);
        when(tasks.quote(any(), any())).thenReturn(Mono.just(quote));
        when(budget.check(runId, quote.credits()))
                .thenReturn(Mono.error(new ApiException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "sandbox-generation-budget-exceeded",
                        "本次沙箱运行的生成预算不足。")));

        StepVerifier.create(tool.execute(
                        context,
                        Map.of(
                                "media_type", "image",
                                "model_id", modelId.toString(),
                                "prompt", "a prompt")))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> assertThat(api.getCode())
                                .isEqualTo("sandbox-generation-budget-exceeded")))
                .verify();

        verify(tasks).quote(any(), any());
        verify(tasks, never()).start(any(), any(), any(), anyString());
    }

    @Test
    void stopsBeforeBudgetCheckWhenTheModelRejectsTheOperation() {
        var tool = new GenerateMediaTool(tasks, budget);
        var modelId = UUID.randomUUID();
        var context = new AgentToolContext(
                UUID.randomUUID(), UUID.randomUUID(), "alice", "workspace-a", Set.of());
        when(tasks.quote(any(), any())).thenReturn(Mono.error(new ApiException(
                HttpStatus.BAD_REQUEST,
                "generation-model-mode-unsupported",
                "当前模型不支持所选生成模式。")));

        StepVerifier.create(tool.execute(
                        context,
                        Map.of(
                                "media_type", "image",
                                "operation", "frame",
                                "model_id", modelId.toString(),
                                "prompt", "a prompt")))
                .expectErrorSatisfies(error -> assertThat(error)
                        .isInstanceOfSatisfying(ApiException.class, api -> assertThat(api.getCode())
                                .isEqualTo("generation-model-mode-unsupported")))
                .verify();

        verifyNoInteractions(budget);
        verify(tasks, never()).start(any(), any(), any(), anyString());
    }

    private static GenerationTaskQuote quote(UUID modelId) {
        return new GenerationTaskQuote(
                UUID.randomUUID(),
                "unit_credit",
                modelId,
                "image",
                "text",
                "credits",
                BigDecimal.TEN,
                "image",
                BigDecimal.ONE,
                Map.of("request", BigDecimal.ONE, "image", BigDecimal.ONE),
                BigDecimal.ONE,
                false);
    }
}
