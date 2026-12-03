import type { ComponentType } from "react";

import { AgentSandboxesRoute } from "./agent-sandboxes/route";
import { AgentSessionsRoute } from "./agent-sessions/route";
import { AiToolsRoute } from "./ai-tools/route";
import { AssetsRoute } from "./assets/route";
import { CapabilitiesRoute } from "./capabilities/route";
import { ConversationRoute } from "./conversation/route";
import { CreateRoute } from "./create/route";
import { DansRoute } from "./dans/route";
import { DeepUnderstandingRoute } from "./deep-understanding/route";
import { ExploreRoute } from "./explore/route";
import { GenerationTasksRoute } from "./generation-tasks/route";
import { ModelPlazaRoute } from "./model-plaza/route";
import { INDEX_PAGE_KEYS, type IndexPageKey } from "./paths";
import { VoiceLibraryRoute } from "./voice-library/route";

export const INDEX_PAGE_VIEWS: Record<IndexPageKey, ComponentType> = {
    [INDEX_PAGE_KEYS.create]: CreateRoute,
    [INDEX_PAGE_KEYS.explore]: ExploreRoute,
    [INDEX_PAGE_KEYS.dans]: DansRoute,
    [INDEX_PAGE_KEYS.aiTools]: AiToolsRoute,
    [INDEX_PAGE_KEYS.assets]: AssetsRoute,
    [INDEX_PAGE_KEYS.deepUnderstanding]: DeepUnderstandingRoute,
    [INDEX_PAGE_KEYS.conversation]: ConversationRoute,
    [INDEX_PAGE_KEYS.modelPlaza]: ModelPlazaRoute,
    [INDEX_PAGE_KEYS.capabilities]: CapabilitiesRoute,
    [INDEX_PAGE_KEYS.voiceLibrary]: VoiceLibraryRoute,
    [INDEX_PAGE_KEYS.generationTasks]: GenerationTasksRoute,
    [INDEX_PAGE_KEYS.agentSessions]: AgentSessionsRoute,
    [INDEX_PAGE_KEYS.agentSandboxes]: AgentSandboxesRoute,
};
