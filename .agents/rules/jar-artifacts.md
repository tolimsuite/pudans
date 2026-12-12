# JAR artifact rule

## Packaging consent (hard)

- Packaging requires explicit user authorization. The standing local-Docker refresh requirement in `AGENTS.md` is explicit authorization for one new higher-version packaging run when a runtime API code or configuration change must be loaded into the local environment. A task-level instruction not to refresh or package overrides it.
- Outside that standing authorization, never run `./gradlew build`, `:appkernel:stageDistribution`, or any Docker build that invokes those tasks until the user explicitly asks to package in the current task.
- Keeping local source, tests and compile checks current does not authorize packaging outside the standing refresh requirement.
- If a task appears to require a runnable JAR for any other reason, stop and ask the user for explicit permission.

## Hard invariant

- Every backend packaging run must produce a new versioned runnable JAR.
- Never overwrite, delete, rename over or replace an existing runnable JAR in `build/appkernel/` or `appkernel/build/libs/`.
- The runnable JAR path is `pudans-<version>.jar`; `version` in `gradle.properties` is the only source of that version.
- Each new version must be higher than every existing `pudans-*.jar` version; do not reuse a version or hide a collision behind an ad-hoc suffix.
- There is no bypass: do not use `clean`, a manual delete, a forced copy, a different task order or an automatic filename suffix to make a colliding build pass.

## Before packaging

1. Read `gradle.properties` and resolve `$version`.
2. Check both output locations:
   ```powershell
   Test-Path "build/appkernel/pudans-$version.jar"
   Test-Path "appkernel/build/libs/pudans-$version.jar"
   ```
3. If either path exists, stop. Increment `version` in `gradle.properties` to a higher version, for example `1.0.4-SNAPSHOT` to `1.0.5-SNAPSHOT`.
4. Run packaging only after the new version is in place.

## Packaging and verification

- Run `./gradlew build` only with the new version.
- Confirm the build reports the new `pudans-<version>.jar` path.
- Confirm the previous JAR still exists at its original path with its original filename.
- If `verifyJarVersion` fails, stop and increment the version; never bypass that task.

## Update log (hard)

- After every successful packaging run, add one entry at the top of the history section in `%USERPROFILE%\Desktop\Pudans-JAR-更新记录.md`; the newest entry stays first.
- Each entry records the version, packaging time, runnable JAR path and size, the changes delivered relative to the previous JAR, the verification commands and results, and the deployment status.
- Summarize only the changes included in that JAR; do not copy unrelated worktree changes into the entry.
- Never overwrite, reorder or remove existing entries.
- If the Desktop path is unavailable, report the failure in the task summary and provide the entry text in the response.

## Failure handling

- A collision means the version was not incremented; it is not a reason to clean the output directory.
- If an old artifact must be replaced, stop and ask the user to choose a new version. Agents do not replace it.
