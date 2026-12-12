<h1 align="center">Pudans</h1>

<p align="center">
  <strong>每一个身份，一个平台。</strong>
</p>

<p align="center">
  一边是用户、用户组、角色、工作区与权限，另一边是审计记录与风险规则。<br>
  Pudans 让管理员在同一个控制台里管理全部能力。
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-blue.svg"></a>
  <img alt="Java 25" src="https://img.shields.io/badge/Java-25-orange.svg">
  <img alt="Spring Boot 4.2" src="https://img.shields.io/badge/Spring_Boot-4.2-6DB33F.svg">
  <img alt="PostgreSQL R2DBC" src="https://img.shields.io/badge/PostgreSQL-R2DBC-4169E1.svg">
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md"><strong>简体中文</strong></a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#架构">架构</a> ·
  <a href="CONTRIBUTING.md">参与贡献</a> ·
  <a href="#贡献者">贡献者</a> ·
  <a href="LICENSE">许可证</a>
</p>

## Pudans 是什么

Pudans 是一个企业身份与权限管理平台。

它将响应式 Spring Boot 后端、以扩展资源（Extension Resource）描述的用户 / 角色 / 工作区 / 菜单 / 权限模型，以及统一的身份与权限 HTTP 接口结合在一起。

## 为什么选择 Pudans

- **不只是登录。** 用户、用户组、角色、权限、工作区、菜单、审计记录与风险规则共享同一套扩展资源模型。
- **响应式优先。** WebFlux、R2DBC 与 Redis 保证请求链路非阻塞。

## 架构

```text
浏览器
   │
   ▼
┌──────────────────────────────────────┐
│ Pudans web (Next.js standalone, 3000)│
└──────────────────┬───────────────────┘
                   │ /apis、/login、/setup
                   ▼
┌──────────────────────────────────────┐
│ Pudans appkernel (Spring Boot, 8090) │
│ 身份 · RBAC · 工作区 · 审计          │
│ 扩展资源 · 风险规则                  │
└───────────┬──────────────┬───────────┘
            ▼              ▼
        PostgreSQL       Redis
```

Web 控制台将接口与认证路径代理到后端。后端负责身份、权限决策、扩展资源协调、审计与风险规则，并通过 HTTP 对外提供接口。

## 仓库结构

| 路径 | 用途 |
| --- | --- |
| `web/` | Next.js 控制台（Docker 中使用 standalone 生产构建） |
| `appkernel/` | 后端核心：身份、权限、扩展机制与 HTTP 接口 |
| `appkernel/src/main/resources/extensions/` | 角色、权限、工作区、菜单的 YAML 配置源 |
| `api-docs/` | OpenAPI 聚合与校验 |
| `platform/appkernel/` | 后端依赖约束（BOM） |
| `gradle/libs.versions.toml` | 后端依赖版本目录 |

## 快速开始

### 使用 Docker Compose 启动完整服务

环境要求：Docker 与 Compose。

```bash
[ -f .env ] || printf 'PUDANS_WEBHOOK_KEYSTORE_PASSWORD=%s\n' "$(openssl rand -hex 32)" > .env
docker compose up --build
```

`.env` 只需创建一次，Compose 会自动读取。`PUDANS_WEBHOOK_KEYSTORE_PASSWORD` 需与 `pudans-data` 卷一同保留；修改后已加密的 Webhook 密钥将无法解密。

| 服务 | 地址 |
| --- | --- |
| Web 控制台 | <http://localhost:3000> |
| API | <http://localhost:8090> |
| API 健康检查 | <http://localhost:8090/actuator/health> |

首次运行时打开 <http://localhost:3000/setup> 创建超级管理员。Pudans 不提供默认凭据，也不包含演示数据。初始化完成前，`/` 也会展示同一个初始化表单。

Compose 使用以下命名卷保存状态：

- `postgres-data`：PostgreSQL 数据目录
- `redis-data`：Redis AOF 文件
- `pudans-data`：后端工作目录（`/data/pudans`），包含日志、密钥与运行时文件

`docker compose down` 保留这些卷；`docker compose down -v` 会删除它们。

Web 镜像在构建时会把 `PUDANS_API_ORIGIN=http://api:8090` 写入 Next.js rewrites，Compose 也会在运行时设置同一个值供服务端接口调用使用。

### 代码变更后刷新 Docker 环境

只要本次变更影响运行时（`web/`、`appkernel/` 或随 JAR 打包的配置），完成代码和测试后必须刷新本地 Docker 业务容器，让运行环境加载最新代码。不能只改源码或只跑测试就结束。

Web：

```bash
docker compose build web
docker compose up -d --no-deps --force-recreate web
```

API：

```bash
# 先确认 gradle.properties 已提升到更高的新版本
./gradlew build
docker compose build api
docker compose up -d --no-deps --force-recreate api
```

刷新只针对 `pudans-web` / `pudans-api` 业务容器。不要用 `docker compose down` 刷新代码，也不要重建 PostgreSQL、Redis、SearXNG，或重启 Docker Desktop / Docker 引擎。

每次刷新后至少验证：

```bash
curl -fsS http://localhost:8090/actuator/health
curl -fsS -o /dev/null http://localhost:3000/sign-in
```

涉及分享功能时，再确认 `http://localhost:3000/s/not-a-token` 返回 200，匿名接口 `http://localhost:3000/apis/api.pudans.tolim.cn/v1alpha1/publicshares/not-a-real-token` 返回 404（不是 401）。

纯文档或不影响运行时的 `api-docs/` 变更不需要刷新容器。该要求对后续每次运行时变更持续生效；后端打包仍必须使用更高版本并写入 JAR 更新记录。

### 从源码运行

环境要求：JDK 25、Node.js 24、可访问的 PostgreSQL 与 Redis。

```bash
docker run -d --name pudans-pgsql \
  -e POSTGRES_DB=pudans \
  -e POSTGRES_USER=pudans \
  -e POSTGRES_PASSWORD=pudans \
  -p 5432:5432 postgres:17-alpine

docker run -d --name pudans-redis -p 6379:6379 redis:7-alpine
```

```bash
export PUDANS_WEBHOOK_KEYSTORE_PASSWORD="$(openssl rand -hex 32)"  # 后续启动沿用该值
./gradlew :appkernel:bootRun
cd web
npm ci
npm run dev
```

默认配置与 `appkernel/src/main/resources/application.yaml` 一致。如果依赖服务使用其他地址，请通过下表中的环境变量覆盖。

## 配置

后端使用标准 Spring Boot 配置，并支持以下环境变量：

<details>
<summary>环境变量</summary>

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `PUDANS_DB_URL` | `r2dbc:postgresql://localhost:5432/pudans` | PostgreSQL R2DBC 地址 |
| `PUDANS_DB_USERNAME` | `pudans` | 数据库用户 |
| `PUDANS_DB_PASSWORD` | `pudans` | 数据库密码 |
| `PUDANS_REDIS_HOST` | `localhost` | Redis 地址 |
| `PUDANS_REDIS_PORT` | `6379` | Redis 端口 |
| `PUDANS_REDIS_PASSWORD` | 空 | Redis 密码 |
| `PUDANS_REDIS_DATABASE` | `0` | Redis 数据库 |
| `PUDANS_WORK_DIR` | `~/.pudans` | 日志与运行时工作目录 |
| `PUDANS_WEBHOOK_KEYSTORE_PASSWORD` | 必填 | 保护工作目录中 Webhook 密钥库的密码 |
| `PUDANS_WEB_SEARCH_ENABLED` | `false` | 启用平台联网搜索工具 |
| `PUDANS_WEB_SEARCH_BASE_URL` | 空 | SearXNG 服务地址；需在 `search.formats` 中启用 `json` |
| `PUDANS_WEB_SEARCH_TIMEOUT` | `10s` | 单次搜索超时 |
| `PUDANS_WEB_FETCH_CONNECT_TIMEOUT` | `5s` | 网页抓取连接超时 |
| `PUDANS_WEB_FETCH_RESPONSE_TIMEOUT` | `10s` | 网页抓取响应超时 |
| `PUDANS_WEB_FETCH_MAX_BYTES` | `2MB` | 网页抓取最大响应体积 |
| `PUDANS_WEB_FETCH_USER_AGENT` | `Pudans-WebFetch/1.0` | 网页抓取 User-Agent |
| `PUDANS_API_ORIGIN` | `http://localhost:8090` | Next.js rewrites 与服务端接口调用使用的后端地址 |
| `FEISHU_ENABLED` | `false` | 是否启用飞书登录与资料同步 |
| `FEISHU_APP_ID` / `FEISHU_APP_SECRET` | 空 | 飞书 OAuth 凭据 |
| `FEISHU_REDIRECT_URI` | `{baseUrl}/apis/api.pudans.tolim.cn/v1alpha1/oauth2/callback/feishu` | 飞书回调地址 |
| `WEBAUTHN_RP_ID` | `localhost` | WebAuthn 依赖方 ID |
| `WEBAUTHN_ORIGINS` | `http://localhost:8090` | 允许的 WebAuthn 来源 |

</details>

联网搜索与网页抓取是平台级工具，所有对话模型共用。联网搜索使用独立的 SearXNG 服务，通过 `PUDANS_WEB_SEARCH_BASE_URL` 配置；网页抓取由后端直接提供，不依赖任何 AI 渠道。

使用 `--spring.profiles.active=dev` 可启用本地开发配置（`application-dev.yaml`），其中会开启 Basic Auth 与调试日志。

敏感信息应放在环境变量或本地配置中，禁止提交到仓库。

## 构建与测试

```bash
./gradlew test                    # 后端测试
./gradlew build                   # 后端构建
./gradlew :api-docs:validateOpenApiDocs
```

`make verify` 会执行后端编译 / 测试 / OpenAPI 校验，以及 `git diff --check`。

## 参与贡献

提交 Pull Request 前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。权威工程规范位于 [AGENTS.md](AGENTS.md) 与 [`.agents/rules`](.agents/rules)，Agent 技能位于 [`.agents/skills`](.agents/skills)。

## 贡献者

感谢每一位参与 Pudans 开发的人。

<p align="center">
  <a href="https://github.com/ParsonByte/pudans/graphs/contributors">
    <img src="https://contrib.rocks/image?repo=ParsonByte/pudans" alt="Pudans 贡献者">
  </a>
</p>

由 [@ParsonByte](https://github.com/ParsonByte) 维护。查看完整的[贡献者图谱](https://github.com/ParsonByte/pudans/graphs/contributors)。

## 安全

请不要在公开 Issue 中报告安全漏洞。请私下联系仓库所有者，并提供复现步骤与受影响版本。禁止提交凭据、令牌、私钥或生产数据。

## 许可证

Copyright (C) 2026 ParsonByte。

Pudans 是自由软件：你可以依据自由软件基金会发布的 GNU 通用公共许可证第 3 版（或你选择的任何更新版本）的条款重新分发和 / 或修改它。

Pudans 分发时希望它有用，但不提供任何担保，甚至不提供适销性或特定用途适用性的默示担保。详情见 [LICENSE](LICENSE) 中的 GNU 通用公共许可证原文；如有歧义，以英文原文为准。
