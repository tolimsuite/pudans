# No mock or demo data rule

## Scope (hard)

Do not add mock, fake, demo, sample, seeded, stubbed, hard-coded or placeholder product data anywhere in the repository. This includes:

- Backend responses, DTO defaults, fallback branches, error payloads and bootstrap data.
- Frontend pages, stores, hooks, fixtures, static assets and empty-state fallbacks.
- Database seeds, extension YAML, setup flows and Docker images.
- Tests, test fixtures, API collections, scripts and documentation examples that are wired into the product.

Build against real APIs, real persistence and real configuration. If a dependency is unavailable, return an explicit empty, loading, unavailable or error state. Do not fabricate data to make a page or test look complete.

## Allowed

- Mockito mocks for collaborators in backend tests, as long as they do not introduce fake product data.
- Transient records created by a test through the real persistence or HTTP layer for that test, then removed.
- Empty, loading, error, permission-denied and not-configured states that are clearly labelled and contain no invented content.
- Static UI decoration that is not presented as a user, generation, template, work, activity, asset or other product record.

## Forbidden

- `demo`, `mock`, `fake`, `seed`, `stub` or `sample` modules, routes, stores, assets, fixtures or flags.
- Demo-mode switches, query parameters, environment variables or build flags that inject synthetic product data.
- Hard-coded lists, counts, names, images, audio, video, timestamps or IDs that pretend to be real records.
- Fallback data that hides a failed or empty API response.
- Seeded users, works, assets, templates, activities, comments, likes, views or AI models.
- Placeholder generated media presented as a real generation result.
- Test fixtures that ship with the product or are imported by production code.

## Enforcement

Before reporting a change as complete:

1. Search the changed files and the repository for forbidden data:

   ```bash
   rg -n -i 'mock|fake|demo|seed|stub|sample' <changed paths>
   find . -type d \( -iname 'mock' -o -iname 'demo' -o -iname 'seed' -o -iname 'fixture*' -o -iname 'stub*' \)
   ```

2. Inspect every API response, store default, fallback branch and static asset added by the change.
3. Remove synthetic data and replace it with a real API call, real persistence or an explicit empty/error state.
4. Record the search result and the cleanup in the task summary.

If the check finds pre-existing mock or demo data, do not extend it. Remove it when the change touches that area, or report it as a separate blocker.

## Exceptions

This rule has no product-data exception. A demo may exist only outside the repository, in a disposable external environment, and must never be committed or used to make a test pass.
