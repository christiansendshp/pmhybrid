# Roadmap

Keep `## Active work` small: only tasks in progress, paused, or next to take.
Full pending work lives in `## Plan`. Verified completed capability belongs in
`Features.md`; history belongs in `Agentslog.md`.

Every row carries a `Name`: a short, descriptive title of 10 words or fewer.
Put the rest of the detail in `Description` (or the table's own free-text
column, for `## Near term`) — never pack it into `Name`. `claim`/`pause`/
`done` refuse a row whose Name is missing or over 10 words, and copy it
verbatim into the matching Agentslog entry, so the log always names the task
the same way the Roadmap does.

Every row below uses the same trailing four columns — Status, Owner, Depends
on, Pause reason — so `claim`/`pause`/`done` can edit them by position
regardless of table. `claim` moves a row from `## Plan` (or `## Gaps, Bugs &
Technical Debt`) into `## Active work`; `done` removes it once verified.

Status here is workflow state, not the epistemic Status used in
`ProductDescription.md`/`Stack_Tecnologies.md`: exactly one of `TODO`,
`IN_PROGRESS`, `PAUSE`, `DONE`. Branch/PR is not a column here — note it in
the `done`/`claim` call's summary or the Agentslog entry, so row shape stays
stable for positional edits.

## Active work

| ID | Name | Description | Acceptance check | Status | Owner | Depends on | Pause reason |
|---|---|---|---|---|---|---|---|
| TASK-24 | Register the agents of SMARTHR with their aliases | BLOQUEADA (BLOQUEO): needs the owner signed in to register three agents (ADR-040). | Every SMARTHR agent name resolves to a registered agent. | PAUSE | claude-sonnet-5-5@2026-12-04T15:03:52Z | TASK-02 | BLOQUEO |

<!-- context:end -->

## Near term

Work further out than `## Plan`'s next eligible task. Promote a row into
`## Plan` manually when it becomes actionable; `claim` does not read this
table. No `Description` column here — keep `Name` itself to 10 words or
fewer.

| ID | Name | Acceptance check | Status | Depends on |
|---|---|---|---|---|
| — | — | — | TODO | — |

## Plan

Full pending work, under the IDs it already had: the legacy IDs of this project (`EPIC-nn`, `FEATURE-nn`,
`TASK-nn`) are kept as written, which is why they sit in the section the skill exempts from its ID convention.
Epics and features are rows like the rest, each one naming its parent in its Description.

**Vision:** `PM Hub: a project management hub for teams of people and AI agents, kept in sync with each project's own Markdown documents`

### F00-ORPHANED — Open work under its original IDs

| ID | Name | Description | Acceptance check | Status | Owner | Depends on | Pause reason |
|---|---|---|---|---|---|---|---|
| EPIC-02 | Agent identity, development and QA on the Kanban, more views | BLOQUEADA (BLOQUEO) by FEATURE-10. Plan: docs/agent-stage-and-kanban-plan.md. | Every feature under it is done. | PAUSE | claude-sonnet-5-5@2026-10-26T23:32:48Z | FEATURE-10 | BLOQUEADA: by FEATURE-10 |
| FEATURE-10 | Agents identify themselves, and the app knows who they are | BLOQUEADA (BLOQUEO) by TASK-24, its only open task. | Every task under it is done. | PAUSE | claude-sonnet-5-5@2026-10-26T23:32:46Z | TASK-24 | BLOQUEADA: by TASK-24 |

## Gaps, Bugs & Technical Debt

Errors, defects, or significant technical debt found by any agent. Same
trailing columns as above, so an entry can be `claim`ed and `done` like any
task. ID prefix marks the kind: `Fxx-GAP-xx` (missing capability),
`Fxx-BUG-xx` (defect), `Fxx-DEBT-xx` (technical debt). This project's own
IDs (`GAP-nn`, `BUG-nn`, `DEC-nn`) are kept as written. The answered questions (`DEC-001` to `DEC-006`) and
other rows finished before 2026-12-03 are in `docs/history/Roadmap-closed-20261203.md`.

| ID | Name | Severity | Phase | Description | Status | Owner | Depends on | Pause reason |
|---|---|---|---|---|---|---|---|---|
| GAP-82 | Keep VALIDAR under five minutes on a busy machine | LOW | — | BLOQUEADA: needs the owner to choose among the options below; nothing in this repository lowers the time without one of them. Evidence 2026-12-04: green in 310 s, one run past 600 s, while another project compiled. 2026-12-09: a whole run took `check` 12 s, `lint` 13 s, `typecheck` 20 s, `build` 23 s, unit 95 s (api 13 s, web 64 s), e2e 220 to 293 s, 5 to 6.5 minutes in all; CI takes 310 to 491 s. The e2e wall time is the sum of its tests over 12 workers (2322 s / 12 = 194 s against 199 s measured), so it is bound by total work and not by a long tail; the longest files are the ones that run the installed skill (`ledger-qa-handoff` 161 s, `ledger-name` 83 s, whose single tests take 26 to 59 s). Before: a run of the api e2e under load failed 5 files (brief-scenarios, project-onboarding, realtime, write-back-origin, notification-retention) with P2028 "transaction already closed": 29 s passed on a 20 s sync transaction, or a 30 s hook timeout; the same files passed alone (35 of 35) and the whole e2e passed on the next run (845 of 845, 220 s). Options: (1) accept about 6 minutes of VALIDAR on this machine and rerun the e2e step alone when a run fails with P2028 (what was done); (2) add an environment variable for the 20 s sync and write-back transaction timeout, set higher in the e2e config (touches `env.validation.ts`, `.env.example`, `deploy.env.example`, `docker-compose.prod.yml`, `docs/deployment.md`; a change of configuration surface that is the owner's to take); (3) patch the installed skill so `check` and `claim` spawn fewer processes (diverges from the install, undone by the next adoption). Raising `E2E_MAX_WORKERS` is measured not to help (docs/testing.md). | PAUSE | claude-sonnet-5-5@2026-12-09T13:44:02Z | — | BLOQUEO |
| GAP-84 | Move tar to 8 once the Angular CLI does | LOW | — | BLOQUEADA: needs an @angular/cli release on tar 8 (its Dependabot pull request, ADR-039) or the owner's yes to force the override. Evidence 2026-12-09: after GAP-83 `pnpm audit` reports 38 advisories (21 high, all `tar` 7.5.24 asking for 8.x; 15 moderate in fast-uri, glob, minimatch, ip-address, qs and @vitest/mocker; 2 low), reached through `@angular/cli`, `pacote` and `node-gyp` or the test tooling; none ships (`pnpm audit --prod` finds none). tar 8 is a new major inside the install tooling that no test of this repo exercises, so no override forces it. | PAUSE | claude-sonnet-5-5@2026-12-09T12:24:33Z | GAP-83 | BLOQUEO |

## Out of scope

- `Anything not in the rows above; the product's own list is in docs/ProductDescription.md`
