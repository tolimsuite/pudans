# 从创作到管控的真实数据链路

本文记录前台【创作】、前台【DANS 对话】、后台【生成任务】【资产与主体】【会话与运行】【音色库】之间的真实数据链路。所有接口和字段均来自当前仓库实现，不使用 Mock、演示或种子数据。

## 1. 技术边界

- 前端是 Next.js 16 + React 19 + TDesign React + TanStack Query，不是 Vue。仓库没有 Pinia，也不允许为了本任务引入 Vue/Pinia。
- 需求中的 `useTaskStore`、`useAssetStore` 用仓库已有的 `createStore` + `useStore` 实现 React 等价物。
- 服务端数据由 TanStack Query 缓存管理；store 只保存跨页面共享的“最近一次提交 / 完成 / 资产”状态和后台筛选条件。
- 后台列表统一使用 `ConsoleTable`（内部是 TDesign `Card` + `Table`），状态使用 `t-tag`，操作使用 `t-button`，筛选使用 `t-select`，前端进度使用 `t-progress`。

## 2. 前后端 API 规范

统一前缀：`/apis/api.pudans.tolim.cn/v1alpha1`。

### 2.1 前台创作

| 用途             | 方法与路径                                  | 关键参数                                 | 返回                                                          |
| ---------------- | ------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------- |
| 读取真实创作目录 | `GET /catalogs/-/creation?mode={operation}` | `mode`：`text`、`reference`、`speech` 等 | `AiCreationCatalog`，包含媒体类型、可用模型、参数 schema      |
| 生成前报价       | `POST /generationtasks/-/quote`             | `GenerationTaskStartRequest`             | `GenerationTaskQuote`，返回真实计价规则、credits、计量单位    |
| 发起生成         | `POST /generationtasks/-/start`             | 同上报文，请求头必须带 `Idempotency-Key` | `GenerationTaskSummary`，`201 Created`；幂等重放返回 `200 OK` |
| 个人任务列表     | `GET /generationtasks/-/mine?limit={n}`     | `limit`                                  | `GenerationTaskPage`                                          |
| 单任务进度       | `GET /generationtasks/{name}/status`        | 任务 UUID                                | `GenerationTaskStatusView`，含任务与尝试记录                  |
| 任务事件流       | `GET /generationtasks/{name}/events`        | `Last-Event-ID` 可回放                   | `text/event-stream`                                           |
| 任务结果         | `GET /generationtasks/{name}/result`        | 任务 UUID                                | 归档文件、`registrationState`、`resultAssetIds`               |
| 重试失败任务     | `POST /generationtasks/{name}/-/retry`      | 任务 UUID                                | `GenerationTaskSummary`                                       |

`GenerationTaskStartRequest`：

```json
{
  "mediaType": "video",
  "operation": "text",
  "modelId": "8f6a6f38-9f6c-4f31-9a0d-5a2f1c7e6b10",
  "prompt": "海边的日落，镜头缓慢推进",
  "settings": {
    "resolution": "768P",
    "duration": 4,
    "ratio": "16:9",
    "quantity": 1
  },
  "inputAssetIds": [],
  "sessionId": null,
  "runId": null,
  "parentTaskId": null,
  "parentAssetId": null
}
```

`GenerationTaskSummary` 的关键返回字段：

```json
{
  "id": "0d7f0d3e-6a0c-4a44-9a60-3f0f9d7a2a11",
  "mediaType": "video",
  "operation": "text",
  "modelId": "8f6a6f38-9f6c-4f31-9a0d-5a2f1c7e6b10",
  "prompt": "海边的日落，镜头缓慢推进",
  "status": "provider_running",
  "resultAssetIds": [],
  "errorCode": null,
  "createdAt": "2026-12-01T08:00:00Z",
  "startedAt": "2026-12-01T08:00:02Z",
  "finishedAt": null
}
```

### 2.2 后台管控

| 用途               | 方法与路径                                                                                   | 关键参数                 | 返回                                            |
| ------------------ | -------------------------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------- |
| 全平台生成任务     | `GET /generationtasks/-/all?before={cursor}&limit={n}`                                       | 时间游标、数量           | `GenerationTaskPage`                            |
| 全平台资产         | `GET /assets/-/all?kind={kind}&source={source}&q={q}&cursor={cursor}&limit={n}`              | 类型、来源、搜索、游标   | `AssetPage`                                     |
| 资产类型/来源分面  | `GET /assets/-/all-facets`                                                                   | 无                       | `AssetFacets`，真实 `total`、`kinds`、`sources` |
| 全平台会话统计     | `GET /agentsessions/-/all-summary`                                                           | 无                       | `AgentSessionSummary`，含会话数和 Token 聚合    |
| 全平台会话列表     | `GET /agentsessions/-/all?limit={n}`                                                         | 数量                     | `AgentSessionPage`                              |
| 全平台音色         | `GET /voices/-/all?limit={n}`                                                                | 数量                     | `VoiceProfilePage`                              |
| 新建音色           | `POST /voices/-/create`                                                                      | 名称、来源资产、设计描述 | `VoiceProfile`                                  |
| 发布/停用/归档音色 | `POST /voices/{id}/publish`、`POST /voices/{id}/disable`、`POST /voices/{id}/manage/archive` | 音色 UUID                | `VoiceProfile`                                  |

`AgentSessionSummary` 的 Token 字段来自 `agent_messages.usage_jsonb` 中助手消息的真实用量：

```json
{
  "total": 12,
  "active": 3,
  "latestMessageAt": "2026-12-01T08:10:00Z",
  "totalInputTokens": 182340,
  "totalOutputTokens": 92110,
  "totalTokens": 274450
}
```

### 2.3 音色下拉

前台创作框读取：

| 用途     | 方法与路径                       | 过滤                         |
| -------- | -------------------------------- | ---------------------------- |
| 公开音色 | `GET /voices/-/public?limit={n}` | 服务端只返回已发布、可用记录 |
| 我的音色 | `GET /voices/-/mine?limit={n}`   | 服务端按当前账号和工作区过滤 |

前端只接受 `status === "ACTIVE"` 的音色，后台启用的音色会直接出现在下拉框中，不维护第二份前端清单。

## 3. 数据库结构与关键字段映射

唯一 schema 真源：`appkernel/src/main/resources/schema-postgresql.sql`。本任务不新增 SQL 文件、不引入 JDBC 或迁移工具。

### 3.1 `generation_tasks`

| 列                                          | 类型                                     | 说明                                                                                                                        |
| ------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `id`                                        | `UUID`                                   | 任务主键                                                                                                                    |
| `owner_id` / `workspace_id`                 | `VARCHAR(255)`                           | 归属，个人列表按此过滤                                                                                                      |
| `session_id` / `run_id`                     | `UUID`                                   | 可选，关联 DANS 会话与运行                                                                                                  |
| `media_type` / `operation`                  | `VARCHAR(32)`                            | 图片、视频、音频与操作类型                                                                                                  |
| `model_id`                                  | `UUID NOT NULL REFERENCES ai_models(id)` | 真实生成模型                                                                                                                |
| `prompt` / `settings_jsonb`                 | `TEXT` / `JSONB`                         | 提示词与收敛后的参数                                                                                                        |
| `input_asset_ids_jsonb`                     | `JSONB`                                  | 输入资产（参考图、首帧等）                                                                                                  |
| `status`                                    | `VARCHAR(32)`                            | `queued`、`dispatching`、`provider_running`、`downloading`、`archiving`、`retry_queued`、`succeeded`、`failed`、`cancelled` |
| `provider_task_id`                          | `VARCHAR(255)`                           | 供应商任务标识                                                                                                              |
| `result_asset_ids_jsonb`                    | `JSONB`                                  | 成功结果资产列表，支持一条任务多结果                                                                                        |
| `quota_reservation_id`                      | `UUID`                                   | 真实预扣记录                                                                                                                |
| `idempotency_key`                           | `VARCHAR(255) UNIQUE`                    | 幂等键，服务端按 owner/workspace 再哈希                                                                                     |
| `error_code` / `error_message`              | `VARCHAR(128)` / `TEXT`                  | 失败原因                                                                                                                    |
| `created_at` / `started_at` / `finished_at` | `TIMESTAMPTZ`                            | 生命周期时间                                                                                                                |

### 3.2 需求字段的真实落位

| 需求字段      | 真实落位                                                                                           | 设计说明                                                           |
| ------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `status`      | `generation_tasks.status`                                                                          | 单一状态字段，后台标签和进度都由它派生                             |
| `model_name`  | `generation_tasks.model_id -> ai_models.display_name / logical_name`                               | 不冗余存模型名；模型改名后历史任务仍显示最新真实名称               |
| `cost_tokens` | `generation_tasks.quota_reservation_id -> ai_quota_reservations.reserved_credits / actual_credits` | 生成任务按 credits 计费，不是 LLM Token；Token 统计属于 Agent 会话 |
| `asset_id`    | `generation_tasks.result_asset_ids_jsonb` + `assets.generation_task_id`                            | 任务可产出多个资产，因此用双向关联而不是单列                       |

生成任务的后台读模型可以用一条只读聚合查询得到，不需要新增表：

```sql
SELECT
    t.id,
    t.status,
    t.media_type,
    t.operation,
    m.display_name AS model_name,
    m.logical_name AS model_logical_name,
    q.reserved_credits,
    q.actual_credits,
    t.result_asset_ids_jsonb,
    t.created_at,
    t.finished_at
FROM generation_tasks t
JOIN ai_models m ON m.id = t.model_id
LEFT JOIN ai_quota_reservations q ON q.id = t.quota_reservation_id;
```

### 3.3 `assets`

| 列                                 | 类型                                   | 说明                                           |
| ---------------------------------- | -------------------------------------- | ---------------------------------------------- |
| `id`                               | `UUID`                                 | 资产主键                                       |
| `owner_id` / `workspace_id`        | `VARCHAR(255)`                         | 归属                                           |
| `kind`                             | `VARCHAR(32)`                          | `image`、`video`、`audio`、`document`、`other` |
| `source`                           | `VARCHAR(32)`                          | `creation`、`chat`、`upload`                   |
| `storage_file_id`                  | `VARCHAR(255)`                         | 真实存储文件                                   |
| `generation_task_id`               | `UUID REFERENCES generation_tasks(id)` | 反向关联生成任务                               |
| `parent_asset_id`                  | `UUID REFERENCES assets(id)`           | 编辑、续写、放大等派生链                       |
| `prompt` / `settings_jsonb`        | `TEXT` / `JSONB`                       | 生成上下文                                     |
| `content_type` / `size`            | `VARCHAR(255)` / `BIGINT`              | 文件事实                                       |
| `width` / `height` / `duration_ms` | `INT` / `INT` / `BIGINT`               | 媒体事实                                       |
| `status`                           | `VARCHAR(32)`                          | 资产状态                                       |

资产入库时由 `GenerationTaskPipeline.register()` 使用任务真实归属创建逻辑资产，并把 `generation_task_id` 写回；因此资产的模型归属可以通过 `assets.generation_task_id -> generation_tasks.model_id` 唯一确定，不会跨模态串线。任务与资产的状态流转在同一个 pipeline 中完成：供应商成功 -> 下载 -> 归档 -> 登记资产 -> `succeeded`。

### 3.4 Agent Token

`agent_messages.usage_jsonb` 由 `AiUsage.toMap()` 写入：

```json
{
  "inputTokens": 1024,
  "outputTokens": 512,
  "cachedTokens": 0,
  "totalTokens": 1536,
  "complete": true
}
```

全平台汇总只统计 `role = 'assistant'` 且包含 `totalTokens` 的消息，并按 `agent_sessions.owner_id/workspace_id` 支持个人视图。后台不读 `ai_usage_records` 冒充 Agent Token，因为 Agent 运行时没有调用该记录器。

## 4. 状态机与真实进度

后台不返回供应商百分比。前端进度条是“真实任务阶段”的派生值，不是伪造的供应商进度：

| 任务状态                  | 界面文案      | 进度 |
| ------------------------- | ------------- | ---- |
| `queued` / `retry_queued` | 排队中        | 10   |
| `dispatching`             | 分发中        | 25   |
| `provider_running`        | 供应商运行中  | 50   |
| `downloading`             | 下载中        | 75   |
| `archiving`               | 归档中        | 90   |
| `succeeded`               | 成功          | 100  |
| `failed` / `cancelled`    | 失败 / 已取消 | 100  |

实现位置：`web/src/modules/_workspace/_console/modules/dans/creation-tasks/composables/_task-status.ts` 的 `generationTaskProgress()` 与 `isActiveGenerationTaskStatus()`。前台 `useCreationTasks` 只在存在活跃任务时每 3 秒轮询；后台任务页活跃时 3 秒、全部终态后 15 秒轮询。

## 5. Pinia 等价状态同步设计

### 5.1 Pinia 概念映射

| Pinia           | 当前仓库                                       |
| --------------- | ---------------------------------------------- |
| `defineStore`   | `createStore<T>(initialState)`                 |
| `useXxxStore()` | `useStore(store)`，基于 `useSyncExternalStore` |
| action          | 导出的普通函数，内部 `store.setState`          |
| `$subscribe`    | `store.subscribe(listener)`                    |

实现文件：

- `web/src/stores/create-store.ts`
- `web/src/stores/use-store.ts`
- `web/src/stores/_workspace/task-store.ts`
- `web/src/stores/_workspace/asset-store.ts`

### 5.2 `useTaskStore`

```ts
export type TaskSyncState = {
  submitting: boolean;
  lastTaskId: string | null;
  lastTaskStatus: string | null;
  lastSubmittedAt: string | null;
  lastCompletedTaskId: string | null;
  lastCompletedAssetId: string | null;
};
```

动作：

- `beginTaskSubmission()`：提交开始，防重复点击。
- `markTaskSubmissionFailed()`：提交失败，恢复按钮。
- `markTaskSubmitted(task, queryClient)`：记录真实任务 ID/状态，同时失效前台个人任务和后台平台任务查询。
- `reconcileGenerationTasks(tasks, queryClient)`：轮询结果进入 store；首次发现新的 `succeeded` 任务时记录 `resultAssetIds[0]` 并失效后台任务、资产、资产分面、公开作品。

`CreateView` 通过 `useTaskStore()` 读取提交中状态和最近任务，在输入框上方用 TDesign `Tag` 展示真实任务状态；`handleSend` 在 `taskSync.submitting` 时直接返回，避免重复提交和重复扣费。

一个 action 同时完成“前台成功 + 后台刷新”的关键代码：

```ts
export function markTaskSubmitted(task: GenerationTaskSummary, queryClient: QueryClient): void {
  const taskId = task.id;

  if (!taskId) {
    markTaskSubmissionFailed();
    return;
  }

  taskStore.setState((state) => ({
    ...state,
    lastCompletedTaskId: task.status === "succeeded" ? taskId : state.lastCompletedTaskId,
    lastSubmittedAt: new Date().toISOString(),
    lastTaskId: taskId,
    lastTaskStatus: task.status ?? "queued",
    submitting: false,
  }));
  void Promise.all([
    queryClient.invalidateQueries({ queryKey: CREATION_TASKS_QUERY_KEY }),
    queryClient.invalidateQueries({ queryKey: DANS_CREATION_TASKS_KEY }),
  ]);
}
```

任务完成后：

```ts
markAssetSynced(latestSucceeded.resultAssetIds?.[0]);
void Promise.all([
  queryClient.invalidateQueries({ queryKey: CREATION_TASKS_QUERY_KEY }),
  queryClient.invalidateQueries({ queryKey: CREATE_PUBLIC_WORKS_QUERY_KEY }),
  queryClient.invalidateQueries({ queryKey: DANS_CREATION_TASKS_KEY }),
  queryClient.invalidateQueries({ queryKey: DANS_CREATION_ASSETS_KEY }),
  queryClient.invalidateQueries({ queryKey: DANS_CREATION_ASSET_FACETS_KEY }),
]);
```

### 5.3 `useAssetStore`

```ts
export type AssetSyncState = {
  kindFilter: string;
  lastAssetId: string | null;
  lastSyncedAt: string | null;
};
```

- `setAssetKindFilter(kind)`：后台资产页图片/视频/音频筛选，查询键带 `kind`，由后端真实过滤。
- `markAssetSynced(assetId)`：任务成功写入资产后记录最近资产，后台同标签页即时显示“最近入库”。

### 5.4 与服务端缓存的职责边界

- TanStack Query 只缓存服务端列表和统计；后台页面轮询保证跨标签页、跨浏览器最终一致。
- store 不复制服务端列表，避免第二份数据源和口径漂移。
- 同标签页内：提交 -> store invalidation -> 前台/后台查询立即重取。
- 其他标签页：后台任务 3 秒、资产 15 秒、会话统计 10 秒轮询，作为真实接口的最终一致兜底。

## 6. 前台【创作】页核心代码

### 6.1 参数收敛与防高扣费

提交前经过三层：

1. 输入框 `canSubmit` 要求提示词非空、已选择模型、当前没有提交中。
2. 创作框按安全下限生成默认参数，`safeCreationSettings()` 再按模型声明的参数 schema 收敛取值；视频缺 `resolution` 或 `duration` 时直接抛错，未声明的参数不会发送。
3. 后端 `GenerationParameterSchema` 再次校验：视频缺分辨率返回 `generation-resolution-invalid`，缺时长返回 `generation-duration-invalid`；`GenerationTasks.start` 在落库前完成计价、配额预扣和模型/媒体/操作校验。

默认值优先最低成本档，实际取值只从模型声明的档位中选择：

- MiniMax H3 标准版声明 768P / 2K，默认取最低档 768P、默认时长 4 秒；Highspeed、Lite、Max 的最低档为 480P，默认时长 4 或 5 秒。
- 视频默认时长优先取模型声明的默认值，未声明时回退到 4 秒；分辨率和图片尺寸按声明的档位从低到高选择，绝不发送空值。
- 图片默认尺寸不低于 1024×1024 面积；模型只声明更小尺寸时回退到其最大可用档。
- 选择逻辑实现在 `chat-input-catalog.ts` 的 `normalizeParameterValue()`、`safeEnumFallback()` 和 `safeNumericFallback()`，参数档位仍来自 `AiCreationModel.params` / `parameter_schema_jsonb`。
- `start` 拒绝客户端自带 `quotaReservationId`，预扣只能由服务端创建。

### 6.2 提交任务

`web/src/modules/_workspace/_index/modules/create/index.tsx`：

```tsx
const handleSend = async (submission: ComposerSubmission) => {
    if (taskSync.submitting) {
        return;
    }

    beginTaskSubmission();

    try {
        const effectiveSubmission = normalizeSubmission(submission);
        const selectedModel = /* 从真实创作目录按 modelId 找到模型 */;
        const settings = safeCreationSettings(selectedModel, effectiveSubmission.mediaMode, creationSettings({
            ...effectiveSubmission,
            operation,
            parameterKeys,
            provider: selectedModel.provider,
        }));

        const task = await startCreationGeneration({
            files: effectiveSubmission.files,
            mediaMode: effectiveSubmission.mediaMode,
            modelId: effectiveSubmission.requestId ?? selectedModel.id ?? effectiveSubmission.modelId,
            operation,
            prompt: effectiveSubmission.prompt,
            settings,
        });
        markTaskSubmitted(task, queryClient);
        prompt.success("生成任务已提交。");
    } catch (error) {
        markTaskSubmissionFailed();
        prompt.error({ content: consoleErrorMessage(error), title: "生成失败" });
        throw error;
    }
};
```

输入框上方用 TDesign `Tag` 展示同一份 store 中的真实提交状态，`submitting` 期间同时禁用重复提交：

```tsx
{
  taskSync.submitting || taskSync.lastTaskId ? (
    <div className={styles.composerNotice} role="status">
      {taskSync.submitting ? (
        "正在提交生成任务…"
      ) : (
        <>
          <span>最近任务 {taskSync.lastTaskId?.slice(0, 8)}</span>
          <Tag size="small" theme={generationTaskStatusTheme(taskSync.lastTaskStatus)} variant="light">
            {generationTaskStatusLabel(taskSync.lastTaskStatus)}
          </Tag>
        </>
      )}
    </div>
  ) : null;
}
```

`startCreationGeneration()` 先上传输入文件得到真实资产 ID，再调用：

```ts
await axiosInstance.post(`${API_ROOT}/generationtasks/-/start`, body, {
  headers: {
    "Idempotency-Key": crypto.randomUUID(),
    ...csrfHeaders(),
  },
});
```

### 6.3 真实进度展示

`create-feed.tsx` 把个人任务查询结果交给 `CreateShowcaseFeed`；`CreateShowcaseFeed` 按真实状态计算进度并传给 `ExploreCard`：

```tsx
const progress =
    status === "generating" ? generationTaskProgress(rawStatus) : undefined;

<ExploreCard
    progress={card.progress}
    status={card.status}
    ...
/>
```

`explore-card.tsx` 内使用 TDesign `Progress`，状态徽标使用 `Tag`：

```tsx
{
  resolvedStatus === "generating" && progress != null ? (
    <span className={styles.cardProgress}>
      <Progress label={false} percentage={progress} size="small" strokeWidth={4} theme="line" />
    </span>
  ) : null;
}
```

后台任务表使用 TDesign `Tag` 区分颜色：失败/取消为 `danger`，成功为 `success`，重试排队为 `warning`，排队为 `default`，其余处理中为 `primary`。

## 7. 音色库联动

前后台共用同一组真实接口，没有前端内置音色数组：

- 前台：`composer-audio-advanced-dialog.tsx` 读取 `listPublicVoices()` 和 `listMyVoices()`，合并后只保留 `ACTIVE` 音色，作为创作框下拉数据源。
- 后台：`voice-library/index.tsx` 使用 `listAllVoices()`、`createVoice()`、`updateManagedVoice()`、`publishVoice()`、`disableVoice()`、`archiveManagedVoice()`，支持 `t-upload` 上传来源资产和真实试听。
- 音色生成：`GenerationTasks` 校验 `voiceId` 属于当前模型，跨模型音色返回 `voice-model-mismatch`。

## 8. 后台页面改造

| 页面       | 真实数据                                        | 本轮改动                                                            |
| ---------- | ----------------------------------------------- | ------------------------------------------------------------------- |
| 生成任务   | `GET /generationtasks/-/all`                    | 活跃 3 秒 / 终态 15 秒轮询；当前页任务口径；复用统一状态/进度函数   |
| 资产与主体 | `GET /assets/-/all`、`GET /assets/-/all-facets` | 类型筛选走真实 `kind`；分面选项来自后端；15 秒轮询；最近入库标记    |
| 会话与运行 | `GET /agentsessions/-/all-summary`              | 增加真实 Token 总量；10 秒轮询；前台新会话/运行完成时失效同一查询键 |
| 总览       | 多接口聚合                                      | 增加 Token 总量；复用共享查询键，前台动作可触发概览刷新             |

MiniMax 的历史退役模型仍保留在 `ai_models` / `ai_channel_models` 中，控制台的模型列表、模型矩阵与默认模型下拉只展示官方启用目录；“渠道路由”审计页仍保留全部真实路由，便于核对历史数据。隐藏不等于删除数据库记录。

## 9. 红线核对

- 无 Mock/demo/seed：所有列表来自真实接口，空态显示真实空态。
- 默认值优先最低成本档，具体取值只在模型声明的档位中选择；缺失关键参数直接拒绝。
- 不跨模态归属：`assets.generation_task_id` 指向真实任务，模型由 `generation_tasks.model_id` 唯一确定。
- 不伪造进度：进度是任务生命周期的派生值，供应商不提供百分比时不声称是供应商进度。
- TDesign：新增/改动的列表、卡片、标签、按钮、下拉、进度条分别使用 `Table/Card`、`Tag`、`Button`、`Select`、`Progress`。
- 远程操作：未 push、未创建或修改 PR。

## 10. 验证

见本轮任务总结中的实际命令与结果。代码变更同时需要通过：

```bash
./gradlew :appkernel:test
./gradlew :api-docs:validateOpenApiDocs
git diff --check
cd web && npm run check
```

本轮实测：后端测试、OpenAPI 校验、`npm run build`、改动文件的 Prettier/ESLint 均通过；`npm run check` 的 lint、typecheck、knip 通过，`format:check` 仍报告仓库中 410 个既有未格式化文件，未在本任务中执行全仓格式化。
