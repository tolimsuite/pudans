package cn.tolim.pudans.core.creation.content;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import cn.tolim.pudans.contract.creation.CreationValues;
import cn.tolim.pudans.contract.creation.Work;
import cn.tolim.pudans.infra.r2dbc.creation.InteractionRepository;
import cn.tolim.pudans.infra.utils.RequestIdentity;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.data.redis.core.ReactiveValueOperations;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

class WorkViewCountersTest {

    private static final Instant NOW = Instant.parse("2026-11-25T08:00:00Z");

    private static final RequestIdentity ALICE = new RequestIdentity("alice", "workspace-a");

    private static final Duration VIEW_WINDOW = Duration.ofHours(24);

    private final ReactiveStringRedisTemplate redisTemplate = mock(ReactiveStringRedisTemplate.class);

    @SuppressWarnings("unchecked")
    private final ReactiveValueOperations<String, String> valueOperations =
            mock(ReactiveValueOperations.class);

    private final InteractionRepository interactions = mock(InteractionRepository.class);

    private WorkViewCounters counters;

    @BeforeEach
    void setUp() {
        counters = new WorkViewCounters(redisTemplate, interactions);
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
    }

    @Test
    void countsTheFirstViewWithinTheWindow() {
        var work = work("bob", "workspace-b", CreationValues.CONTENT_STATUS_PUBLISHED, CreationValues.VISIBILITY_PUBLIC, NOW, 4);
        var key = "creation:work:view:" + work.id() + ":alice";
        when(valueOperations.setIfAbsent(eq(key), eq("1"), eq(VIEW_WINDOW))).thenReturn(Mono.just(true));
        when(interactions.recordView(
                        eq(work.id()),
                        eq("alice"),
                        eq("workspace-a"),
                        eq(NOW)))
                .thenReturn(Mono.just(5L));

        StepVerifier.create(counters.record(ALICE, work, NOW))
                .expectNext(5L)
                .verifyComplete();
    }

    @Test
    void skipsARepeatedViewWithinTheWindow() {
        var work = work("bob", "workspace-b", CreationValues.CONTENT_STATUS_PUBLISHED, CreationValues.VISIBILITY_PUBLIC, NOW, 4);
        var key = "creation:work:view:" + work.id() + ":alice";
        when(valueOperations.setIfAbsent(eq(key), eq("1"), eq(VIEW_WINDOW))).thenReturn(Mono.just(false));

        StepVerifier.create(counters.record(ALICE, work, NOW))
                .expectNext(4L)
                .verifyComplete();

        verify(interactions, never()).recordView(any(), anyString(), anyString(), any());
    }

    @Test
    void skipsTheAuthorsOwnView() {
        var work = work("alice", "workspace-a", CreationValues.CONTENT_STATUS_PUBLISHED, CreationValues.VISIBILITY_PUBLIC, NOW, 4);

        StepVerifier.create(counters.record(ALICE, work, NOW))
                .expectNext(4L)
                .verifyComplete();

        verifyNoInteractions(redisTemplate, interactions);
    }

    @Test
    void skipsUnpublishedViews() {
        var work = work("bob", "workspace-b", CreationValues.CONTENT_STATUS_DRAFT, CreationValues.VISIBILITY_PRIVATE, null, 4);

        StepVerifier.create(counters.record(ALICE, work, NOW))
                .expectNext(4L)
                .verifyComplete();

        verifyNoInteractions(redisTemplate, interactions);
    }

    @Test
    void skipsCountingWhenRedisIsUnavailable() {
        var work = work("bob", "workspace-b", CreationValues.CONTENT_STATUS_PUBLISHED, CreationValues.VISIBILITY_PUBLIC, NOW, 4);
        when(valueOperations.setIfAbsent(anyString(), anyString(), any(Duration.class)))
                .thenReturn(Mono.error(new IllegalStateException("redis down")));

        StepVerifier.create(counters.record(ALICE, work, NOW))
                .expectNext(4L)
                .verifyComplete();

        verify(interactions, never()).recordView(any(), anyString(), anyString(), any());
    }

    private static Work work(
            String ownerId,
            String workspaceId,
            String status,
            String visibility,
            Instant publishedAt,
            long viewCount) {
        return new Work(
                UUID.randomUUID(),
                ownerId,
                workspaceId,
                "title",
                "description",
                null,
                null,
                null,
                null,
                null,
                null,
                List.of(),
                Map.of(),
                status,
                visibility,
                viewCount,
                0,
                0,
                0,
                0,
                publishedAt,
                NOW,
                NOW);
    }
}
