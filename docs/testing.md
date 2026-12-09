# Testing

## Layout

| Suite             | Location                          | Runner                                                              | What it covers                                                                                                       |
| ----------------- | --------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `apps/api` unit   | `src/**/*.spec.ts`                | Vitest (`vitest.config.ts`)                                         | Pure logic: parsers, policy checks, utility functions — no DB, no HTTP                                               |
| `apps/api` e2e    | `test/**/*.e2e-spec.ts`           | Vitest (`vitest.config.e2e.ts`)                                     | Full `Nest.js` app + real Postgres via `supertest` — every module's real behavior                                    |
| `apps/web` unit   | `src/app/**/*.spec.ts`            | Vitest via Angular's `@angular/build:unit-test` builder (`ng test`) | Component/service logic with `TestBed`, mocked HTTP                                                                  |
| `apps/web` a11y   | `apps/web/a11y/*.spec.ts`         | Playwright (`playwright.config.a11y.mts`) + `@axe-core/playwright`  | Real-browser WCAG 2.2 AA scan (Roadmap GAP-25) against the app shell + 5 representative pages                        |
| `apps/web` UI e2e | `apps/web/e2e/specs/**/*.spec.ts` | Playwright (`playwright.config.e2e.mts`)                            | PM Hub walked by role through the real UI on a stack of its own (Roadmap TEST-02, ADR-026); see "UI e2e suite" below |

Both apps' Vitest configs load `unplugin-swc` alongside `vite-tsconfig-paths`
(ADR-003, `Stack_Tecnologies.md`) — esbuild's default TS transform silently
drops `emitDecoratorMetadata`, which NestJS's constructor-type-based DI
depends on; swc's transform preserves it.

## Commands

```bash
pnpm -r test          # both apps' unit suites
pnpm --filter api test        # api unit only
pnpm --filter web test        # web unit only
pnpm test:e2e          # api e2e only (root script -> pnpm --filter api test:e2e)
pnpm --filter api test:cov       # api unit with coverage and its floor
pnpm test:e2e:cov      # api e2e with coverage and its floor
pnpm test:backup          # the backup and restore-check scripts of deploy/backup, against a throwaway Postgres container (needs docker; Roadmap TASK-52)
pnpm test:a11y          # web a11y only (root script -> pnpm --filter web test:a11y); needs Chromium: pnpm --filter web exec playwright install chromium
pnpm test:e2e:ui          # the whole UI e2e suite (Roadmap TEST-02); one script per block: test:e2e:ui:smoke|equipo|proyectos|tareas|kanban|sync|vistas|recorridos
pnpm test:e2e:ui:reset    # puts the suite's own database (pmhybrid_e2e_ui) back to its known state; pnpm test:e2e:ui:typecheck type-checks the suite alone
pnpm -r lint            # oxlint (api) + eslint (web)
pnpm -r build            # nest build + ng build
pnpm typecheck          # builds shared-types, then type-checks everything the builds leave out too (below)
```

`pnpm typecheck` (Roadmap GAP-65, ADR-035) exists because neither build reads the tests and Vitest does not check types. In
the API it checks source, specs, e2e specs, helpers, the seed, `scripts/` and the Vitest configs
(`apps/api/tsconfig.typecheck.json`); in the web app the application, its specs, the UI e2e suite and, through
`apps/web/tsconfig.tools.json`, the accessibility suite and the Playwright and Vitest configs. Templates are type-checked by
`ng build` and `ng test`, not here. The API is an ES module, so a package subpath without an `exports` map is imported with its
file extension (`import type { App } from 'supertest/types.js'`).

`pnpm test:e2e` needs a migrated, seeded Postgres — most specs log in as the
seeded demo actor (`prisma/demo-credentials.ts`). Outside CI it runs against
its own `pmhybrid_test` database, never `apps/api/.env`'s `DATABASE_URL`
(see "Local e2e database" below) — one-time setup:

```bash
docker compose up -d                        # from the repo root
pnpm --filter api test:e2e:db:setup          # creates/migrates/seeds pmhybrid_test
```

Re-run `test:e2e:db:setup` after adding a new Prisma migration.

## e2e conventions worth knowing before adding a spec

- Each spec file boots its own full `Nest.js` app (`Test.createTestingModule`)
  in `beforeEach`/`afterEach` — expensive, but every test gets an application
  with a clean in-memory state (not a clean database — see below).
- **The files a worker runs share its loaded modules and globals**
  (`isolate: false` in `vitest.config.e2e.ts`, ADR-027, Roadmap GAP-52): the
  application is imported once per worker instead of once per file. So:
  - A spec that changes something outside its application (a spy, `process.env`,
    a global, a prototype) puts it back in the same test, its `finally` or its
    `afterEach`.
  - No `vi.mock` in an e2e spec: the module may already be loaded. Override the
    provider in the testing module instead.
  - `test/setup-shared-prisma.ts` runs before every file; what it patches goes
    in once per worker, kept on `globalThis`.
  - Which files share a worker changes from run to run. To chase a suspected
    order dependence, repeat the run with `--sequence.shuffle.files` and
    `--sequence.seed=<n>`; a failure that goes away with `--isolate` means a
    file is leaking.
- **Local e2e database.** `vitest.config.e2e.ts` points local (non-CI) runs
  at a separate `pmhybrid_test` database (`test.env.DATABASE_URL`, gated on
  `!process.env.CI`) instead of the dev database `docker compose`/the API dev
  server use. Every e2e spec creates several throwaway projects with no
  cleanup — before this, that meant every local `test:e2e` run leaked dozens
  of "... E2E ..." rows straight into "My Projects" in the actual app. One-
  time setup: `pnpm --filter api test:e2e:db:setup`. **A local run starts by
  resetting that database** (Roadmap TEST-01a): `test/global-setup.ts` runs
  `prisma migrate reset` and the seed against `pmhybrid_test` before the suite, so
  it no longer grows by thousands of rows across runs (it did, and past a few
  thousand projects the list endpoints degraded). It costs about ten seconds, only
  ever touches a database named exactly `pmhybrid_test` (it refuses anything
  else), and does nothing in CI, whose Postgres is a fresh container. Set
  `E2E_KEEP_DB=1` to skip it and inspect what a run left behind. Within one run
  the database is still shared by every spec — scope assertions to IDs your own
  test created; never assert "the list does NOT contain X" against a shared
  resource's full history. `notifications.e2e-spec.ts`
  and `roadmap-dependencies.e2e-spec.ts` show this pattern (scoping by
  `syncRunId`/target id, not by type alone). A count of what is unread, or
  anything else that cannot be scoped to an ID, takes an actor the test creates:
  the demo owner is shared by the files running in parallel, and one of them
  can notify the owner between two calls (Roadmap GAP-59).
- Tests that write to a Roadmap document use `createScratchDocsPath()`
  (`test/helpers/scratch-docs.ts`) — a fresh temp directory per test, never
  this repo's own `docs/`.
- `SYNC_SCHEDULER_ENABLED=false` is set for the whole e2e config
  (`vitest.config.e2e.ts`) — each spec file's app would otherwise run its own
  background cron sync against every project in the shared database,
  contending for the same per-project Postgres advisory lock
  (`pg_advisory_xact_lock`) that write-back and manual sync both take.
- **The API dev server (`nest start --watch`) must be stopped before running
  `test:e2e` locally.** A live dev server's own `SyncSchedulerService`
  contends for the same advisory locks and causes real, intermittent
  flakiness — not a config issue, an actual second writer racing the tests.
  Restart it afterward if you need it.
- Prefer running the full e2e suite **twice** in a row before trusting a
  "all green" result on anything touching async event listeners
  (`@nestjs/event-emitter`) or transaction ordering: `EventEmitter2.emit()`
  is fire-and-forget and does not await listeners (`emitAsync()` does) — a
  race there passed standalone but failed intermittently under the full
  suite's parallel load, and only running it more than once surfaced it.
- **What makes the suite fast, so a new spec keeps it so** (Roadmap TASK-27: from 330–440 s to about
  170 s for the e2e, and under five minutes for `VALIDAR` as a whole). The applications a file boots in
  its tests share **one `PrismaService`** (`test/setup-shared-prisma.ts`, registered in
  `vitest.config.e2e.ts`): starting a Prisma query engine cost about two seconds in every test, measured
  at 20 ms once shared. It is connected by the first query, capped at 6 connections
  (`test/e2e-limits.ts`) and ended when the file is done; the suite runs at most 12 files at once, so it
  asks Postgres for at most 72 of its 100 connections (`too many clients already` is what a larger pool or
  more workers produces). Do not call `PrismaService` lifecycle methods in a spec, and do not make one
  of your own with `new PrismaService()`. The other costs to remember: a test that starts the skill's
  `init` pays a shell start (a few seconds on Windows), so use it only when the test runs the skill
  (`ledger-name` and `ledger-qa-handoff` write the two files they need otherwise); and what a test does
  to **every** project in the shared database (the LLM queue did) grows with the rest of the suite, so it
  has to cost nothing for the projects that have nothing to do.

## UI e2e suite (Roadmap TEST-02, ADR-026)

`apps/web/e2e/` walks PM Hub the way its people and agents use it, role by role, in a real Chromium and in
Spanish: team and roles, projects, tasks, the Kanban circuit, sync with the documents, the tracking views and
four end-to-end journeys. It does not repeat `apps/api/test` (the API's own rules) nor `apps/web/a11y`. The
functional map it is built on, its test data, and the result of the last run (scenario × role × result, the
assumptions, the bugs it reproduces, the missing `data-testid`s) are in `docs/qa/`.

**Its own stack.** Ports 3000/4200 are the persistent Docker stack and the dev database `pmhybrid` holds real
projects, so the suite never touches either. `playwright.config.e2e.mts` starts the API on **3100** (migrations,
then `nest start` without watch, `SYNC_SCHEDULER_ENABLED=false`, `PROJECT_DOCS_BROWSE_ROOT` = `apps/web/e2e/.work`)
against the database **`pmhybrid_e2e_ui`** of the dev Postgres (`docker compose up -d`; the first run creates it),
and the web on **4210**; every browser context gets a `config.js` pointing at 3100. It refuses to reuse a server
unless `E2E_UI_REUSE=1` (handy while writing a spec with both servers already up). Needs Chromium:
`pnpm --filter web exec playwright install chromium`.

**Known state.** `e2e/setup/reset.ts` (also `pnpm test:e2e:ui:reset`) refuses any database but
`pmhybrid_e2e_ui`, truncates every table but the actors and the role catalog, deletes what the specs created,
re-seeds, and copies the demo documents into `e2e/.work/docs/` and points the projects there, so no write-back
reaches the repo's `docs/` nor the seed's demo files. The `setup` project resets from scratch and then, through
the UI, creates the personas of each project role on the Team page, adds them to the demo projects from each
project's header and keeps one session per role in `e2e/.auth/`. Every spec file starts with `resetBeforeAll()`,
which keeps the personas and their grants, so the files do not depend on their order.

**Conventions.**

- Page objects in `e2e/pages/`, helpers in `e2e/fixtures/`, people in `e2e/personas/personas.ts`. Locate by role
  and accessible name; the app has no `data-testid`, and where there is no accessible hook the page object says
  so and `docs/qa/reporte.md` lists the id to add.
- Scenarios are written as `test.step` "Dado / Cuando / Entonces" from the user's point of view, and assert what
  the user sees, never only that nothing broke.
- No `waitForTimeout`. Wait for the UI's state, for a response (`my-permissions` before asserting that a control
  is absent), or for a request (`sendsTransition` proves a drop sent nothing; asserting "no alert" right after a
  drop passes before the API answers). Notifications arrive by WebSocket push: assert the bell of a page left open.
- A reproduced product bug keeps the scenario's own assertion and is wrapped in `expectBug('BUG-nn', …, assertion)`: only that assertion
  is expected to fail (a broken step before it still fails the test), and the test fails, saying so, once the bug
  is fixed; a scenario with no UI at all is
  `test.fixme` with the reason. Every `BUG-nn` has its row in `docs/Roadmap.md`.
- One worker: the specs move the same seeded tasks. The API throttles 100 requests a minute per route, counted for
  every project and person (`GET /projects/:id` is asked on every page load of a project): inside a project, move
  through its tabs and links instead of reloading. A fixture fails any test that gets a 429, saying so.
- A full run takes about 8 minutes (7.7 measured on 2026-12-03, 99 tests). It is not wired into CI. Its HTML report is `apps/web/playwright-report-e2e/`.

**Trouble.** Pages blank with "does not provide an export named …" in the console: the dev server's cache holds
an old `@pmhybrid/shared-types`; stop the servers and delete `apps/web/.angular/cache`.

## Coverage floor (Roadmap TEST-01b)

Coverage of `apps/api/src` is measured with `@vitest/coverage-v8` and gated by a
floor set just under the value measured on 2026-09-21, so it cannot fall
without CI saying so. There are two floors because the two suites cover
different things: the unit specs exercise pure logic and small services, the
e2e suite runs the whole app through HTTP.

| Suite | Statements | Branches  | Functions | Lines     | Config                          |
| ----- | ---------- | --------- | --------- | --------- | ------------------------------- |
| unit  | 42 (43.8)  | 41 (43.2) | 34 (36.5) | 42 (43.5) | `apps/api/vitest.config.ts`     |
| e2e   | 84 (86.2)  | 74 (76.4) | 87 (89.9) | 84 (86.1) | `apps/api/vitest.config.e2e.ts` |

(The number in brackets is what was measured.) A run that drops below a floor
exits non-zero with `Coverage for statements (x%) does not meet global threshold
(y%)`. New code should raise the measured value, not lower it: when it goes up
a few points, raise the floor in the same commit so the gain is kept. The
report is a text summary in the log plus `apps/api/coverage/lcov.info` (ignored
by git). The web unit run has no floor yet.

## How long VALIDAR takes (Roadmap GAP-44)

The whole gate (`check`, `lint`, `build`, unit and e2e) was measured on the development machine on 2026-10-26: 293 to 322 s
before GAP-44, 268 s after it (`check` 35 s, `lint` 6 s, `build` 14 s, unit 44 s, e2e 169 s). What the measure showed,
so the next attempt does not start from zero:

- **`check` was 59 to 73 s, 45 of them in one loop.** The skill's script asked, for each of the 209 Features IDs with no
  DONE entry in the hot log, whether an archive of `docs/history` holds it, one `grep` process per archive (1327 of them
  with 41 archives, and one more archive for every rotation). One `grep` over all the archives answers the same
  question; `check` fell to 25 s alone (ADR-024). Rotating the ledger more often than the skill asks makes more
  archives; rotate when `check` says to.
- **The e2e suite is bound by the machine, not by its ordering.** About 1100 s of tests run over 12 workers; 16 workers
  gave the same wall time (124 s against 130 s of test files) with each test slower. Do not raise `E2E_MAX_WORKERS` to
  win time.
- **The longest files run the skill itself.** `ledger-qa-handoff` (90 s) and `ledger-name` (44 s) call the skill's
  `init`, `claim`, `check` and `status` on a scratch project, 4 to 8 s each on Windows, for 98 s of the 1100. They are
  the contract between the entries PM Hub writes and the skill, so they stay; splitting the files would not lower the
  total work.
- **Measured again on 2026-12-09 (Roadmap GAP-82), 91 files and 845 tests:** `check` 12 s, `lint` 13 s, `typecheck` 20 s,
  `build` 23 s, unit 95 s (api 13 s, web 64 s), e2e 199 to 293 s; 5 to 6.5 minutes in all, so the five-minute mark
  of GAP-44 no longer holds. The e2e wall time stayed the sum of its tests over 12 workers (2322 s / 12 = 194 s, 199 s
  measured), with a median test of 2 s, a 90th percentile of 5.4 s and the skill-running files at the top
  (`ledger-qa-handoff` 161 s, `task-table` 89 s, `pickup-after-assignment` 86 s, `ledger-name` 83 s, `llm` 79 s).
  CI measured 310 to 491 s. Nothing in the repository lowers that without a change the owner has to take (GAP-82).
  **Baseline of the last full VALIDAR on `f5c2542` (HEAD of `origin/develop`, all green): `check` 14 s, `lint` 14 s,
  `typecheck` 25 s, `build` 25 s, unit 94 s (1125 api and 942 web tests), e2e 242 s (845 tests), 414 s in all.**
  Compare the next change against it; GAP-82 holds the options for lowering it.
- Per-file timings: `pnpm exec vitest run --config ./vitest.config.e2e.ts --reporter=json --outputFile=times.json` in
  `apps/api`, then read each `testResults[].endTime - startTime`.

## Timeouts on a busy machine (Roadmap GAP-48)

A test that waits longer than its timeout fails even when nothing is wrong with it, so each suite carries a margin
for a machine that something else is using (VALIDAR shares it with the other projects' sessions):

- **api e2e:** `testTimeout` 40 s and `hookTimeout` 30 s in `apps/api/vitest.config.e2e.ts`.
- **web unit:** `testTimeout` and `hookTimeout` 15 s in `apps/web/vitest-base.config.ts`, which `ng test` reads
  because `angular.json` sets `runnerConfig: true`. The builder looks for that exact name (`vitest-base.config.*`): a
  file called `vitest.config.ts` is ignored without a word, so a test longer than 5 s still fails.
- **A sync that waits too long for the machine:** `SynchronizationService.runSync` and the write-back service hold a
  Prisma transaction that gives up after 20 s (`timeout: 20000`, not configurable). On 2026-12-09 three workers hit it
  in the same second (`P2028`, "29178 ms passed since the start of the transaction") while the machine stalled for
  about 25 s; the five files that failed passed alone (35 of 35) and the next full run was green (845 of 845). A run
  that fails like this is a stalled machine, not a regression: rerun the failing files, then the e2e (GAP-82).
- **api unit:** Vitest's 5 s default; no timeout there has been recorded.
- **web a11y:** `expect.timeout` 15 s in `apps/web/playwright.config.a11y.mts` (30 s for a whole test). On
  2026-12-03, against a database left by the e2e run, a page whose requests all answered 200 was judged late at 5 s:
  single requests took up to 1.7 s while the other worker read the dashboard (GAP-56).
- **A wait inside a test** (`onceMessage` of `realtime.e2e-spec.ts`) starts its clock when the test starts to wait,
  not when it starts to listen: the listener is registered before the requests that cause the event, so the event is
  not missed, and those requests do not spend the wait (GAP-49: on a busy machine two `POST /sync` used the 5 s and
  a push that had arrived was judged late).

Measured on 2026-11-04, the day `app.routes.spec.ts` timed out at 5.6 s under load: the web suite takes 52 s alone
(778 tests) and 109 to 137 s with one CPU burner per core (`node -e 'for(;;){}'`, 20 of them), and passed three times
in a row in that state. Keep the margin when you add a slow spec; raise it only with a measure like this one, and
never to hide a test that is slow on a quiet machine.

## Browser accessibility suite: what it may count on (Roadmap GAP-56)

CI runs `pnpm test:a11y` after the e2e step, on the same database: a seeded one that the e2e run has filled with
hundreds of throwaway projects, some with titles of 300 characters and no space. A developer's database is something
else again. So a spec counts only on this:

- **A board with tasks is the seeded demo project** (`a11y/seeded-board.ts`). The seed creates `pmhybrid-self`
  without a single task; they appear only when it is synchronized, which CI never does, and then they are whatever
  the Roadmap of the day says. Its documents view is the one thing specs read from it: those are the files of the
  checkout.
- **A case that needs a certain value makes it**, by rewriting the answer of the API (`a11y/long-titles.a11y.spec.ts`),
  instead of hoping the database holds it.
- **A failure that only the filled database shows is a real one**: a long title that widens a page is fixed in the
  page, not by cleaning the data.
- **A check that depends on the width of text forces the fraction it fears** (`a11y/mobile-layout.a11y.spec.ts`):
  fonts differ between machines, and the runner of CI cut a fraction of a pixel off a link that showed whole here.
- **A page that draws every row costs the scan in proportion**: My Projects at 616 projects took 16 s of axe
  against 1.4 s at 50, so it draws 50 and offers the rest (ADR-029, Roadmap GAP-58). The 15 s wait of the
  expectations stays: it is the margin the web specs already take on a loaded machine (GAP-48).
- **The API it starts takes more requests a minute** (`RATE_LIMIT_PER_MINUTE` in `playwright.config.a11y.mts`,
  ADR-028): at the default of 100 for each route, a fast run is answered 429 and project pages fall back to the list
  of projects. Locally the suite reuses an API already running on port 3000, which keeps its own limit and its own
  database: start none, or expect that.

## CI

`.github/workflows/ci.yml` (Roadmap GAP-17) runs `lint` → `build` → `typecheck` (Roadmap GAP-65) → unit
tests (the API with its coverage floor) → `prisma migrate deploy` + `prisma db seed` → `test:e2e:cov` (its own floor), on every
push and PR against `main`/`develop`, against a fresh `postgres:17-alpine`
service container (its own `DATABASE_URL`, set at the job's `env:` level —
`vitest.config.e2e.ts`'s `pmhybrid_test` override only applies outside CI) —
so the "shared, never reset" caveat above never applies to a CI run, only to
the long-lived local `pmhybrid_test` database.

A second job, `backup-scripts` (Roadmap TASK-52), runs `sh deploy/backup/test.sh`: it starts a throwaway Postgres container of
its own and restores real dumps with `deploy/backup/backup-postgres.sh` and `restore-check.sh`, so it needs neither the service
container nor a migrated database.

Since Roadmap SECURITY-03 the job also runs `pnpm audit --prod --audit-level=high`
right after installing dependencies, so a known high or critical advisory in
what ships fails the build (dev-only tooling is left out; it is covered by the
weekly Dependabot PRs, `.github/dependabot.yml`, which group the Nest and Angular
packages so a framework bump arrives as one PR). Reproduce it locally with the
same command.

A pull request's run tests the branch merged into `develop` as `develop` was when the run started, so before blaming a
bump, check that `develop` itself was green at that commit (`git log` on the merge line of the run's checkout step).
The two path-confinement failures of Dependabot's NestJS group on 2026-12-03 (pull request 16) were `develop`'s own at
`071af10`, fixed by Roadmap GAP-55 (`e999e38`) a few minutes later; whether the bump passes needs a run on a newer base.
What each open pull request fails on, and that their upgrades wait, is ADR-039.
