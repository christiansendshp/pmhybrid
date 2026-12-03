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
| BUG-32 | My Projects subtitle promises all projects, shows fifty | P3 | — | The page says "Todos los proyectos de los que eres miembro" while it first shows the 50 newest (ADR-029, GAP-60). Acceptance check: the subtitle promises no more than the page shows, and a test holds it. | TODO | — | — | — |
| BUG-33 | Showing more projects leaves focus on a far button | P3 | — | After "Mostrar N más" in My Projects the keyboard focus stays on the button, which ends up below the rows just shown, hundreds of them with many projects. Acceptance check: after showing more, focus is on the first project that appeared; "Mostrar menos" still leaves focus on its button; tests hold both. | TODO | — | — | — |
| BUG-34 | Board export with lanes is ordered by column | P3 | — | With the board grouped in lanes (assignee, phase or epic) "Exportar CSV" writes column by column across all lanes, so the file does not follow what the screen shows (TASK-53). Acceptance check: grouped, the file goes lane by lane as drawn and column by column inside each; ungrouped it is unchanged; tests hold both. | TODO | — | — | — |
| BUG-35 | First sync announces phases that arrived already complete | P3 | — | The first synchronization of an imported project sends every member a PHASE_COMPLETED notification for each phase that was already finished in the documents (TASK-41); nobody finished anything. The seed and the migration of the marker mark such phases silently (GAP-64). Acceptance check: the first read of a project's documents announces no phase and marks the finished ones, and a phase finished by a later sync is announced as before. | TODO | — | — | — |
| BUG-36 | A sync during an agent relink can link stale names | P3 | — | Recorded as a known limitation of BUG-31: a synchronization that links ledger entries while an agent's names change can link them by the old names, until some agent's names change again. Acceptance check: after such a run the entries it linked agree with the names as they are, without making runs and agent edits wait for each other for a whole run; a test reproduces the interleaving without sleeps. | TODO | — | — | — |
| GAP-66 | Component styles exceed the build's size budget | P3 | — | Every build warns that kanban.scss (4.40 kB) and app-shell.scss (4.70 kB) exceed the 4 kB anyComponentStyle budget of apps/web/angular.json. Acceptance check: `ng build` prints no style budget warning, the budget is not raised and the pages look the same. | TODO | — | — | — |
| GAP-67 | Project screen has no way to remove a member | P2 | — | The API removes a project member (BUG-08, GAP-63, ADR-034) and the web client has the call, but no control uses it; the UI e2e suite keeps the scenario as `test.fixme` (mapa-funcional A-02). Acceptance check: whoever holds members.manage can remove a member from the project header after a confirmation that says what happens to their tasks; others see no control; the fixme becomes a real test. | TODO | — | — | — |
| GAP-68 | Task page neither shows nor adds comments | P2 | — | Task comments have a REST endpoint and an MCP tool (GAP-31) and the task page shows none of them (known-limitations, mapa-funcional A-03; UI e2e `test.fixme`). Acceptance check: the task page lists a task's comments with author and time and lets whoever the API allows add one; the fixme becomes a real test. | TODO | — | — | — |

## Out of scope

- `Anything not in the rows above; the product's own list is in docs/ProductDescription.md`
