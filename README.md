<h1 align="center">Pudans</h1>

<p align="center">
  <strong>Every identity. One platform.</strong>
</p>

<p align="center">
  Users, groups, roles, workspaces and permissions on one side, audit records and risk rules on the other.<br>
  Pudans gives operators one console for all of it.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-blue.svg"></a>
  <img alt="Java 25" src="https://img.shields.io/badge/Java-25-orange.svg">
  <img alt="Spring Boot 4.2" src="https://img.shields.io/badge/Spring_Boot-4.2-6DB33F.svg">
  <img alt="PostgreSQL R2DBC" src="https://img.shields.io/badge/PostgreSQL-R2DBC-4169E1.svg">
</p>

<p align="center">
  <a href="README.md"><strong>English</strong></a> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="#contributors">Contributors</a> ·
  <a href="LICENSE">License</a>
</p>

## What is Pudans?

Pudans is an enterprise identity and permission management platform.

It combines a reactive Spring Boot backend, an extension-resource model for users, roles, workspaces, menus and permissions, and HTTP APIs for operating identity and permissions from one place.

## Why Pudans

- **Identity, not just login.** Users, groups, roles, permissions, workspaces, menus, audit records and risk rules share one extension-resource model.
- **Reactive from day one.** WebFlux, R2DBC and Redis keep the request path non-blocking.

## Architecture

```text
Browser
   │
   ▼
┌──────────────────────────────────────┐
│ Pudans web (Next.js standalone, 3000)│
└──────────────────┬───────────────────┘
                   │ /apis, /login, /setup
                   ▼
┌──────────────────────────────────────┐
│ Pudans appkernel (Spring Boot, 8090) │
│ identity · RBAC · workspaces · audit │
│ extension resources · risk rules     │
└───────────┬──────────────┬───────────┘
            ▼              ▼
        PostgreSQL       Redis
```

The web console proxies API and authentication paths to the backend. The backend owns identity, permission decisions, extension reconciliation, audit and risk rules, and exposes them over HTTP.

## Repository layout

| Path | Purpose |
| --- | --- |
| `web/` | Next.js console (standalone production build in Docker) |
| `appkernel/` | Backend core: identity, permissions, extension mechanism and HTTP endpoints |
| `appkernel/src/main/resources/extensions/` | YAML source of truth for roles, permissions, workspaces and menus |
| `api-docs/` | OpenAPI aggregation and validation |
| `platform/appkernel/` | Backend dependency constraints (BOM) |
| `gradle/libs.versions.toml` | Backend dependency version catalog |

## Quick start

### Full stack with Docker Compose

Requirements: Docker with Compose.

```bash
[ -f .env ] || printf 'PUDANS_WEBHOOK_KEYSTORE_PASSWORD=%s\n' "$(openssl rand -hex 32)" > .env
docker compose up --build
```

Create the `.env` file once; Compose reads it automatically. Keep `PUDANS_WEBHOOK_KEYSTORE_PASSWORD` for the lifetime of the `pudans-data` volume; changing it makes existing encrypted webhook secrets unreadable.

| Service | URL |
| --- | --- |
| Web console | <http://localhost:3000> |
| API | <http://localhost:8090> |
| API health | <http://localhost:8090/actuator/health> |

On first run, open <http://localhost:3000/setup> and create the super administrator. Pudans ships no default credentials and no demo data. Before initialization, the same form is served at `/`.

Compose keeps state in named volumes:

- `postgres-data`: PostgreSQL data directory
- `redis-data`: Redis append-only file
- `pudans-data`: backend work directory (`/data/pudans`) with logs, keys and runtime files

`docker compose down` keeps the volumes; `docker compose down -v` deletes them.

The web image bakes `PUDANS_API_ORIGIN=http://api:8090` into the Next.js rewrites at build time, and Compose sets the same value at runtime for server-side API calls.

### Refresh Docker after code changes

When a change affects runtime behavior (`web/`, `appkernel/`, or configuration packaged into the JAR), load the latest code into the local Docker service containers after the code and tests are complete. Do not stop at source edits or host-side tests.

Web:

```bash
docker compose build web
docker compose up -d --no-deps --force-recreate web
```

API:

```bash
# First make sure gradle.properties has been bumped to a higher new version.
./gradlew build
docker compose build api
docker compose up -d --no-deps --force-recreate api
```

Refresh only the `pudans-web` / `pudans-api` service containers. Do not use `docker compose down` for a code refresh, and do not recreate PostgreSQL, Redis, SearXNG, Docker Desktop, or the Docker engine.

After every refresh, verify at least:

```bash
curl -fsS http://localhost:8090/actuator/health
curl -fsS -o /dev/null http://localhost:3000/sign-in
```

When the change affects sharing, also confirm `http://localhost:3000/s/not-a-token` returns 200 and the anonymous endpoint `http://localhost:3000/apis/api.pudans.tolim.cn/v1alpha1/publicshares/not-a-real-token` returns 404 (not 401).

Pure documentation or non-runtime `api-docs/` changes do not require a container refresh. This requirement applies to every subsequent runtime change; backend packaging must still use a higher version and update the JAR log.

### Run from source

Requirements: JDK 25, Node.js 24, PostgreSQL and Redis.

```bash
docker run -d --name pudans-pgsql \
  -e POSTGRES_DB=pudans \
  -e POSTGRES_USER=pudans \
  -e POSTGRES_PASSWORD=pudans \
  -p 5432:5432 postgres:17-alpine

docker run -d --name pudans-redis -p 6379:6379 redis:7-alpine
```

```bash
export PUDANS_WEBHOOK_KEYSTORE_PASSWORD="$(openssl rand -hex 32)"  # reuse this value on later starts
./gradlew :appkernel:bootRun
cd web
npm ci
npm run dev
```

The defaults match `appkernel/src/main/resources/application.yaml`. Override them with the environment variables below when your services use different endpoints.

## Configuration

The backend reads standard Spring Boot configuration and the following environment variables:

<details>
<summary>Environment variables</summary>

| Variable | Default | Purpose |
| --- | --- | --- |
| `PUDANS_DB_URL` | `r2dbc:postgresql://localhost:5432/pudans` | PostgreSQL R2DBC URL |
| `PUDANS_DB_USERNAME` | `pudans` | Database user |
| `PUDANS_DB_PASSWORD` | `pudans` | Database password |
| `PUDANS_REDIS_HOST` | `localhost` | Redis host |
| `PUDANS_REDIS_PORT` | `6379` | Redis port |
| `PUDANS_REDIS_PASSWORD` | empty | Redis password |
| `PUDANS_REDIS_DATABASE` | `0` | Redis database |
| `PUDANS_WORK_DIR` | `~/.pudans` | Logs and runtime work directory |
| `PUDANS_WEBHOOK_KEYSTORE_PASSWORD` | required | Password protecting the webhook keystore in the work directory |
| `PUDANS_WEB_SEARCH_ENABLED` | `false` | Enable the platform web search tool |
| `PUDANS_WEB_SEARCH_BASE_URL` | empty | SearXNG endpoint; its `search.formats` must include `json` |
| `PUDANS_WEB_SEARCH_TIMEOUT` | `10s` | Web search timeout |
| `PUDANS_WEB_FETCH_CONNECT_TIMEOUT` | `5s` | Web fetch connection timeout |
| `PUDANS_WEB_FETCH_RESPONSE_TIMEOUT` | `10s` | Web fetch response timeout |
| `PUDANS_WEB_FETCH_MAX_BYTES` | `2MB` | Maximum web fetch response size |
| `PUDANS_WEB_FETCH_USER_AGENT` | `Pudans-WebFetch/1.0` | Web fetch User-Agent |
| `PUDANS_API_ORIGIN` | `http://localhost:8090` | Backend origin used by the Next.js rewrites and server-side API calls |
| `FEISHU_ENABLED` | `false` | Enable Feishu login and profile sync |
| `FEISHU_APP_ID` / `FEISHU_APP_SECRET` | empty | Feishu OAuth credentials |
| `FEISHU_REDIRECT_URI` | `{baseUrl}/apis/api.pudans.tolim.cn/v1alpha1/oauth2/callback/feishu` | Feishu callback URL |
| `WEBAUTHN_RP_ID` | `localhost` | WebAuthn relying party ID |
| `WEBAUTHN_ORIGINS` | `http://localhost:8090` | Allowed WebAuthn origins |

</details>

Web search and web fetch are platform tools shared by every chat model. Web search uses an independent SearXNG service configured through `PUDANS_WEB_SEARCH_BASE_URL`; web fetch is built into the backend and does not depend on any AI channel.

Use `--spring.profiles.active=dev` for the local development profile (`application-dev.yaml`), which enables basic authentication and debug logging.

Secrets belong in environment variables or local configuration; never commit them.

## Build and test

```bash
./gradlew test                    # backend tests
./gradlew build                   # backend build
./gradlew :api-docs:validateOpenApiDocs
```

`make verify` runs the backend compile/test/OpenAPI gate plus `git diff --check`.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. The authoritative engineering rules live in [AGENTS.md](AGENTS.md) and [`.agents/rules`](.agents/rules); the agent skills are under [`.agents/skills`](.agents/skills).

## Contributors

Thanks to everyone who has contributed to Pudans.

<p align="center">
  <a href="https://github.com/ParsonByte/pudans/graphs/contributors">
    <img src="https://contrib.rocks/image?repo=ParsonByte/pudans" alt="Pudans contributors">
  </a>
</p>

Maintained by [@ParsonByte](https://github.com/ParsonByte). See the full [contributor graph](https://github.com/ParsonByte/pudans/graphs/contributors).

## Security

Do not report security vulnerabilities in public issues. Contact the repository owner privately with reproduction steps and affected versions. Never commit credentials, tokens, private keys or production data.

## License

Copyright (C) 2026 ParsonByte.

Pudans is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

Pudans is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the [GNU General Public License](LICENSE) for more details.
