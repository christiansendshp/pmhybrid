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
| GAP-79 | Reflect changed Description cells of the Roadmap in tasks | MEDIUM | — | The same request: the sync does not read the cell. | TODO | — | GAP-77 | — |
| GAP-80 | Notify members when a sync removes tasks | LOW | — | A removal raises no conflict, so nobody is told (ADR-041). | TODO | — | GAP-77 | — |
| GAP-81 | Keep a claim at rotation when a note follows it | LOW | — | Outside Factory mode an append-log note becomes the task's latest status. | TODO | — | — | — |
| GAP-82 | Keep VALIDAR under five minutes on a busy machine | LOW | — | 2026-12-04: green in 310 s, one run past 600 s, while another project compiled. | TODO | — | — | — |
| GAP-83 | Clear the high advisories of the development dependencies | LOW | — | Evidence 2026-12-09: `pnpm audit --prod --audit-level=high` finds none (the CI gate holds), but `pnpm audit` finds 102 (2 critical: piscina, proxy-addr; 47 high: tar, undici, brace-expansion, @modelcontextprotocol/sdk, vite, zod, tmp, body-parser, source-map-js), reached through `@angular-eslint` and `@angular/cli`, so only in tooling. Raise the floors or `pnpm.overrides` where a patched release exists, then check VALIDAR. | TODO | — | — | — |

## Out of scope

- `Anything not in the rows above; the product's own list is in docs/ProductDescription.md`
