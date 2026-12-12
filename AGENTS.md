# AGENTS.md

Pudans is an enterprise identity and permission management platform. The backend is Java 25 / Spring Boot on a Gradle multi-module build in `appkernel/`, listening on `8090` and exposing HTTP interfaces. The runnable backend jar is written to the root `build/appkernel/` directory.

## Architecture

- `appkernel/` owns identity, permissions, extension reconciliation and the compatibility APIs. It is a reactive Spring Boot service and exposes HTTP only.
- `./gradlew build` writes a new versioned runnable backend jar to `build/appkernel/`; `appkernel/build/` stays intermediate and the root `build/` directory is the only distribution output.

## Mandatory reading order

This order is a hard requirement. If the required file has not been read, do not start the corresponding operation.

1. Before changing code, tests or configuration: read `.agents/rules/development-repo.md`, `.agents/rules/package-layout.md`, `.agents/rules/reuse-and-cleanup.md`, `.agents/rules/testing.md`, `.agents/rules/no-mock-data.md`, `.agents/skills/development-repo/SKILL.md` and `.agents/skills/reuse-check/SKILL.md`.
2. Before packaging the backend JAR or changing JAR output tasks: read `.agents/rules/jar-artifacts.md`.
3. Before staging or committing: read `.agents/rules/commit.md` and `.agents/skills/commit-repo/SKILL.md`.
4. Before writing or changing a comment: read `.agents/rules/comments.md` and `.agents/skills/comments/SKILL.md`.
5. Before adding or changing a role, permission, workspace, menu or extension resource: read `.agents/rules/extensions.md`.
6. Before changing a console page, table, form, modal, detail view or shared console component: read `.agents/rules/console-ui.md`.

The existing `.agents/rules/development.md` and `.agents/skills/development/SKILL.md` remain authoritative for branches, pull requests and merges.

## Reuse first and no redundancy (hard)

- Before creating any class, function, configuration key or data-access method, search the whole repository by responsibility, naming, package path and callers. Use `.agents/skills/reuse-check/SKILL.md`.
- Reuse or extend an existing implementation when it fits. A parallel implementation of the same capability is forbidden.
- Do not leave unused classes, methods, fields, constants, configuration keys, imports, branches, commented-out code, temporary files or duplicate implementations.
- Change only files required by the task; do not refactor, rename or reformat unrelated code.
- Record the reuse search evidence in the pull request or task summary.

## No mock or demo data (hard)

- Do not add mock, fake, demo, seeded or stubbed data anywhere in the repository, including test fixtures and API responses. Build against real APIs and real configuration.
- Backend tests may use Mockito mocks for collaborators, but they must not introduce fake product data.
- Follow `.agents/rules/no-mock-data.md` for the full rule and enforcement checks.

## JAR artifacts (hard)

- Packaging is opt-in, except for the standing local-Docker refresh requirement below: when a runtime API code or configuration change must be loaded into the local Docker environment, that requirement authorizes one new higher-version packaging run for the refresh. Otherwise, do not run `./gradlew build`, `:appkernel:stageDistribution` or any Docker build that writes a JAR until the user explicitly asks to package in the current task. Keeping local source and tests current is allowed.
- Every backend packaging run must use a higher version; never overwrite, delete or replace an existing `build/appkernel/pudans-<version>.jar` or `appkernel/build/libs/pudans-<version>.jar`.
- Before packaging, check both paths. If either exists, stop and increment `version` in `gradle.properties` to a higher version.
- Never use `clean` or a manual delete to bypass the collision guard. Follow `.agents/rules/jar-artifacts.md`.
- After every successful packaging run, add an entry (newest first) with the version, packaging time, JAR path, included changes and verification results to `%USERPROFILE%\Desktop\Pudans-JAR-更新记录.md`.

## Remote operations (hard)

- Agents never push, force-push, delete remote branches or tags, or create, merge or edit pull requests. The user performs every remote operation; stop and ask the user to run the command, even when a task appears to request it.

## Local Docker lifecycle (hard)

- Never restart Docker Desktop or the Docker engine during normal code changes. Forbidden commands include `docker desktop restart`, `docker desktop stop`, `docker desktop start`, `docker desktop update`, killing `Docker Desktop`/`com.docker.backend`/`com.docker.sailor`, and WSL or Windows recovery commands.
- Refresh after every runtime change (hard). Any change that affects runtime behavior under `web/`, `appkernel/`, or packaged runtime configuration must be loaded into the local Docker environment before the task is reported complete. A runtime change is not complete while `pudans-web-1` or `pudans-api-1` still runs an older image. Pure documentation or non-runtime `api-docs/` changes do not require a container refresh.
- For the web service, run `docker compose build web` and then `docker compose up -d --no-deps --force-recreate web`.
- For the API, package a new higher-version JAR as required by the standing refresh rule, then run `docker compose build api` and `docker compose up -d --no-deps --force-recreate api`. If the containerized Gradle build cannot download dependencies, build the API image from the verified host JAR using the established fallback; all version-collision and update-log rules still apply.
- Never use `docker compose down` for a code refresh and never recreate Postgres, Redis or SearXNG to load application code.
- After every refresh, verify `http://localhost:8090/actuator/health` and `http://localhost:3000/sign-in`. If the change affects sharing, also verify `/s/<token>` returns `200` and `/publicshares` is anonymous (an unknown token returns `404`, not `401`).
- If Docker Desktop or the Docker engine is unhealthy, stop and ask the user; do not attempt engine or Desktop lifecycle recovery on your own. Only an explicit user request in the current task authorizes restarting Docker Desktop or the Docker engine.
- When an explicit request requires starting Docker Desktop, launch it only from a non-elevated Explorer session. Never launch it from an elevated administrator terminal or with `Start-Process` from the Codex process; elevated startup breaks the Docker VMM `virtio_vsock` channel with `os error 10022`. Use `C:\Windows\explorer.exe "F:\Docker\Docker Desktop.exe"` and verify `docker desktop status` is `running`.

## Agent rules

Read the matching rule under `.agents/rules` before starting a task, and follow it for the whole task:

| Rule | File | Summary |
| --- | --- | --- |
| Commit | `.agents/rules/commit.md` | Single-line Conventional Commits, title only |
| Comments | `.agents/rules/comments.md` | Code files only, `//` single-line Chinese comments only |
| Code style | `.agents/rules/code-style.md` | Formatting, naming, single responsibility, types, errors |
| SQL | `.agents/rules/sql.md` | R2DBC only; no new SQL files; no JDBC or migrations |
| Tech stack | `.agents/rules/tech-stack.md` | Required versions, prohibited stacks, dependency and configuration rules |
| Development | `.agents/rules/development.md` | Branching, pre-commit checks, PRs, dependencies, secrets, review |
| Development (repo) | `.agents/rules/development-repo.md` | Mandatory read order, reuse first, no redundancy, minimal diff |
| JAR artifacts | `.agents/rules/jar-artifacts.md` | Package on explicit request or required local-Docker refresh; new version per packaging run; never overwrite existing JARs; log every build in the desktop update document |
| Package layout | `.agents/rules/package-layout.md` | Seven top-level packages, mirror of contract and core by business domain, no service directories or Service classes |
| Reuse and cleanup | `.agents/rules/reuse-and-cleanup.md` | Search dimensions, decision tree, cleanup checklist |
| Extensions | `.agents/rules/extensions.md` | Extension directory layout, template naming, menu and permission placement |
| Console UI | `.agents/rules/console-ui.md` | Ant Design and ProComponents usage, responsive layout, bulk actions, Feishu-backed user provisioning and shared component placement |
| Testing | `.agents/rules/testing.md` | Test-first behaviour changes, JUnit commands, no disabled tests |
| No mock data | `.agents/rules/no-mock-data.md` | No mock, fake, demo, seeded, stubbed or placeholder product data; real APIs and real configuration only |
| Skill authoring | `.agents/rules/skills.md` | `.agents/skills/<name>/` layout and SKILL.md requirements |

Precedence: explicit task instructions > `.agents/rules` > default habit. When two rules conflict, follow the more specific or stricter one.

## Skills

Skills live in `.agents/skills/<name>/` and are entered through `SKILL.md`. Layout, naming and content requirements are defined in `.agents/rules/skills.md`.

| Skill | Use it when |
| --- | --- |
| `commit` | Staging and committing work, drafting or rewriting a commit message |
| `commit-repo` | Committing with mandatory scope, stash and reuse checks |
| `comments` | Adding, reviewing or cleaning up source comments |
| `code-style` | Implementing, refactoring or reviewing code against the style rule |
| `development` | Starting a branch, preparing a PR, changing dependencies, merging |
| `development-repo` | Running the mandatory development flow from rules to verified change |
| `reuse-check` | Searching for reusable implementations before creating code |
| `skill-authoring` | Creating, editing or validating a skill under `.agents/skills` |

## Rule and skill index

| File | Purpose | Trigger | Mandatory |
| --- | --- | --- | --- |
| `.agents/rules/development-repo.md` | Development flow and hard reuse/no-redundancy rules | Before any code, test or configuration change | Yes |
| `.agents/rules/jar-artifacts.md` | New version per packaging run; never overwrite existing JARs | Before packaging or changing JAR output tasks | Yes |
| `.agents/rules/package-layout.md` | Seven top-level packages, business domain mirror, role directories and naming | Adding or moving any package, class or interface | Yes |
| `.agents/rules/reuse-and-cleanup.md` | Search dimensions, decision tree and cleanup checklist | Before any new implementation and after implementation | Yes |
| `.agents/rules/extensions.md` | Extension directory layout, template naming, menu and permission placement | Adding or changing a role, permission, workspace, menu or extension resource | Yes |
| `.agents/rules/console-ui.md` | Console layout, responsiveness, component placement, user provisioning and detail-page rules | Changing a console page, table, form, modal, detail view or shared console component | Yes |
| `.agents/rules/testing.md` | Test-first behaviour changes and test commands | Before changing behaviour and before commit | Yes |
| `.agents/rules/no-mock-data.md` | No mock or demo product data anywhere | Before adding or changing responses, fixtures, sample data, seeds, demos or placeholders | Yes |
| `.agents/rules/commit.md` | Single-line commit format and pre-commit checklist | Before staging or committing | Yes |
| `.agents/rules/comments.md` | Comment format, scope and content | Before writing or changing a comment | Yes |
| `.agents/rules/code-style.md` | Formatting, naming, design, types, errors and cleanup | While implementing, refactoring or reviewing | Yes |
| `.agents/rules/development.md` | Branches, pull requests, dependencies, secrets and review | Branch, PR or merge work | Yes for that workflow |
| `.agents/rules/sql.md` | R2DBC-only data access and SQL boundaries | Any data-access change | Yes |
| `.agents/rules/tech-stack.md` | Required versions, prohibited stacks, dependency and configuration rules | Dependency, build or configuration change | Yes |
| `.agents/rules/skills.md` | Skill directory layout and SKILL.md requirements | Creating or editing a skill | Yes |
| `.agents/skills/development-repo/SKILL.md` | Executable development flow | Before any code, test or configuration change | Yes |
| `.agents/skills/reuse-check/SKILL.md` | Executable reuse search and decision procedure | Before creating any implementation | Yes |
| `.agents/skills/commit-repo/SKILL.md` | Executable commit flow with scope and stash checks | Before staging or committing | Yes |
| `.agents/skills/development/SKILL.md` | Branch, PR and merge procedure | Branch, PR or merge work | Yes for that workflow |
| `.agents/skills/commit/SKILL.md` | Base commit procedure | Commit work | Yes for that workflow |
| `.agents/skills/comments/SKILL.md` | Comment cleanup procedure | Comment authoring or review | Recommended |
| `.agents/skills/code-style/SKILL.md` | Style implementation and review checklist | Implementation or review | Recommended |
| `.agents/skills/skill-authoring/SKILL.md` | Skill creation and validation procedure | Skill authoring | Recommended |

## Layout

| Path | Purpose |
| --- | --- |
| `appkernel/` | Backend core: identity, permissions and the extension mechanism |
| `appkernel/src/main/resources/extensions/` | YAML source of truth for roles, permissions, workspaces and menus; see `.agents/rules/extensions.md` |
| `api-docs/` | OpenAPI aggregation and validation, no business code |
| `platform/appkernel/` | Backend dependency constraints (BOM) |
| `gradle/libs.versions.toml` | Version catalog; backend dependency changes go here |
| `build/appkernel/` | Distribution output: new versioned runnable backend JARs; previous versions stay untouched |

## Commands

```bash
./gradlew test                 # backend tests
./gradlew build                # explicit request or standing local-Docker refresh; bump version first and package a new build/appkernel/pudans-<version>.jar
```

Backend tests must pass before committing (see `.agents/rules/development.md` and `.agents/rules/testing.md`).

## Formatting sources

`.editorconfig` is the only source of truth for formatting. Never reformat by hand and never bypass checks with disable comments.
