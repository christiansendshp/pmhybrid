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
| TASK-24 | Register the agents of SMARTHR with their aliases | BLOQUEADA (BLOQUEO): needs SMARTHR's live data and a person's decision on agent names. | Every SMARTHR agent name resolves to a registered agent. | PAUSE | claude-sonnet-5-5@2026-10-26T23:24:36Z | TASK-02 | BLOQUEADA: see Description |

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
| BUG-23 | Board cannot move tasks to QA when reviewer required | P3 | — | Reproduced by the UI e2e suite (TEST-02d, specs/02-proyectos/configuracion.spec.ts): with "Exigir un revisor independiente" on (BR-013), dragging a card from EN DESARROLLO to QA always fails, because the board never asks for a reviewer nor sends one; the card goes back with "This project requires a reviewer to move a task to QA" (English, BUG-22). Only the task page can make that move. | TODO | — | — | — |
| BUG-26 | Viewer can run a manual sync | P3 | — | Reproduced by the UI e2e suite (TEST-02f): "Sincronizar ahora" shows to a VIEWER and POST /projects/:id/sync checks no permission. Rests on assumption A-05 of docs/qa/mapa-funcional.md (a sync is an action a reader should not have); a product decision may call it intended. | TODO | — | — | — |
| GAP-63 | Removed member stays as owner in the Roadmap | P3 | — | Removing a member unassigns their open tasks in PM Hub, but their name stays in the Owner cell or entry of those rows (found while fixing BUG-29), so an agent reading the document still sees them holding the work. Acceptance check: after a removal the rows of the tasks they held no longer name them, in the three formats, and a later sync raises no conflict. | TODO | — | — | — |
| GAP-64 | Demo seed leaves its finished phase unannounced | P3 | — | Flaky UI test (specs/05-sync-documentos/conflictos.spec.ts, "la PM y el panel abierto"): the PM sometimes has 1 unread notification right after the reset and first sync (seen on 2026-11-24 and 2026-12-03; the 2026-12-03 trace shows PHASE_COMPLETED "Discovery"). The seed creates Website Relaunch's Discovery phase with all its tasks TERMINADA but without `completionNotifiedAt`, so the first sync or write announces it, after the response, and the test's read of the bell races that. The migration of TASK-41 marked the phases already complete for the same reason. Acceptance check: after a fresh seed a first sync announces no phase, a phase finished afterwards is still announced, and the UI suite passes. | TODO | — | — | — |

## Out of scope

- `Anything not in the rows above; the product's own list is in docs/ProductDescription.md`
