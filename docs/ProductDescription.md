# Product description

## Operational summary

- Product: `PM Hub — Project Management Hub for Human + AI Agent teams`
- Primary user: `OWNER/PROJECT_ADMIN/PROJECT_MANAGER coordinating humans and AI agents across multiple software projects`
- Core outcome: `Centralized, auditable view of what needs doing, who's doing it (human or AI agent), its state, progress, dependencies, and what changed — kept in sync with each managed project's own Markdown documents`
- Critical invariant: `The app never contradicts or silently overwrites a managed project's own documents; conflicts are surfaced for human resolution, never auto-resolved`

<!-- context:end -->

## Users and outcomes

| User or role | Needed outcome | Status | Source |
|---|---|---|---|
| ADMIN (global) | Create, edit and deactivate the humans and AI agents of the instance | CONFIRMED | brief §3, §4 |
| ADMIN (global) | Configure the LLM (provider, model, API key) the instance uses to summarize long Roadmap titles | CONFIRMED | Roadmap GAP-39 |
| OWNER / PROJECT_ADMIN | Full control of a project's members, roles, and settings | CONFIRMED | brief §4 |
| PROJECT_MANAGER | Create/assign/track tasks, resolve conflicts, monitor progress | CONFIRMED | brief §3, §26 |
| DEVELOPER / QA (human) | Work assigned tasks through Kanban, update status/progress | CONFIRMED | brief §7, §17 |
| AI_AGENT (Codex/Claude/Gemini/custom) | Be assigned tasks and tracked identically to a human actor | CONFIRMED | brief §3 |
| VIEWER | Read-only visibility into a project | CONFIRMED | brief §4 |

## Business rules

| ID | Rule | Status | Source or verification |
|---|---|---|---|
| BR-001 | A task's assignee is locked once status = EN_DESARROLLO: changing it in PM Hub requires a special permission and is always audited. The lock binds changes made in PM Hub, not the document: an owner changed in the Roadmap (an agent claiming a row) is applied by the next sync, audited with origin ROADMAP, unless the assignee was also changed in PM Hub since the last sync, which is a conflict | CONFIRMED | brief §7 |
| BR-002 | Kanban status is written verbatim into the Roadmap.md Status cell of a managed project with the old tables — the raw Prisma enum string, underscore included (PENDIENTE/ASIGNADA/EN_DESARROLLO/QA/TERMINADA). That is the rule of the old tables only: in the tables of the latest skill and in the per-entry YAML format the cell holds the skill's word (TODO/IN_PROGRESS/DONE), translated at the boundary (ADR-022) | CONFIRMED | `apps/api/test/synchronization.e2e-spec.ts` GAP-19 case |
| BR-003 | A Roadmap row that disappears is never taken as completed by default: completion is confirmed by a terminal Agentslog entry. With none, the task leaves every panel and is listed as `ELIMINADA` (a soft delete, undone when its row or a closing entry appears, or by restoring the row from the list). A task already done stays done, and a task that never had a row is left alone (ADR-041). A phase or an epic whose entry leaves with work still open is removed the same way, and one whose work is done stays (ADR-042) | CONFIRMED | owner request 2026-12-04, brief §12, `docs/synchronization.md`, `apps/api/test/roadmap-removal.e2e-spec.ts`, `apps/api/test/late-terminal-entry.e2e-spec.ts` |
| BR-004 | A task cannot be created without indicating which higher-level instance (Phase/Epic/Template/parent Task) it depends on, when applicable | CONFIRMED | brief §9 |
| BR-005 | Progress of a Phase/Epic/Task-with-subtasks is derived from its descendants via a documented strategy, not just a manually entered number, when descendants exist | CONFIRMED | brief §16-17 |
| BR-006 | Hierarchy levels (Phase/Epic/Template/Subtask) are optional per task, not mandatory | CONFIRMED | brief §5 |
| BR-007 | An inactive actor cannot sign in, use an already-issued token, join a project, or be assigned a task; an admin cannot deactivate themselves | CONFIRMED | brief §3, `apps/api/test/actors.e2e-spec.ts` |
| BR-008 | AI agent configuration never stores credentials; secrets come from environment variables | CONFIRMED | brief §28, `agent-config.util.ts` |
| BR-009 | An app-created task needs a title and acceptance criteria, which can change but never be cleared; edits to either reach the task's own Roadmap row without moving it between tables | CONFIRMED | brief §9, §12, `apps/api/test/task-editing.e2e-spec.ts` |
| BR-010 | Removing a task in PM Hub needs task.delete and is a soft delete: it leaves every panel (it is listed as `ELIMINADA`), its Roadmap row is taken out after a REMOVED Agentslog entry, and sync never brings it back or raises a conflict for it | CONFIRMED | brief §25, §31, `apps/api/test/task-removal.e2e-spec.ts`, `apps/api/test/roadmap-removal.e2e-spec.ts` |
| BR-011 | A task read from `Roadmap.md` whose title has more than 10 words is summarized by the instance's configured LLM (Anthropic, OpenAI or OpenRouter, chosen in the app) into a title of at most 10 words plus an extended description; a title of 10 words or fewer is kept and never sent to the LLM. The document's own title is kept in `Task.originalTitle` and `Roadmap.md` is never written by this; an LLM failure leaves the task as it was and never stops the Roadmap's processing | CONFIRMED | Roadmap GAP-39, ADR-020, `docs/title-normalization.md`, `apps/api/test/llm.e2e-spec.ts` |
| BR-012 | The LLM API key is configured only from the app, lives encrypted in the database (not in `.env` or any variable, unlike the agents' credentials of BR-008), and is never returned, logged, audited or shown again: the API says only that one exists | CONFIRMED | Roadmap GAP-39a, ADR-020, `apps/api/test/llm.e2e-spec.ts` |
| BR-013 | A project can require QA approval (off by default): a move to QA then needs a reviewer who holds `task.qa.approve` and is not the task's assignee, and a document cannot close a task that is in QA: sync raises a conflict for someone who can approve | CONFIRMED | DEC-006, `apps/api/test/qa-approval-required.e2e-spec.ts`, `apps/api/test/qa-approval-document.e2e-spec.ts`, `docs/permissions.md` |
| BR-014 | A project can have the QA handoff written into its ledger (off by default): a move to QA, its approval and its return then append the skill's REVIEW entries in the same transaction as the move, only in a Roadmap of the skill's tables, and a project that did not ask for it is written exactly as before | CONFIRMED | Roadmap TASK-08, GAP-40, `apps/api/test/ledger-qa-handoff.e2e-spec.ts`, `docs/synchronization.md` |
| BR-015 | Work the ledger closed that the Roadmap does not carry is shown first and counted only when a person with `task.write` imports it: each ID whose latest entry is the exact `DONE` becomes a done task (`sourceOrigin AGENTSLOG`, no Roadmap row), open work is never imported, and importing twice adds nothing | CONFIRMED | DEC-004 D1, Roadmap TASK-33, TASK-34, `apps/api/test/untracked-import.e2e-spec.ts` |
| BR-016 | The forecast of when a project's open work ends is a range, never a single date, and it is always shown with the scope that keeps arriving; with fewer than 2 complete weeks of history it gives no date and says there is not enough history, and when new work arrives as fast as it closes it gives no date and says the work does not converge | CONFIRMED | `docs/tracking-improvement-plan.md` FEATURE-01, Roadmap TASK-35, `docs/metrics.md`, `apps/api/src/modules/metrics/pace.util.spec.ts` |
| BR-017 | What changed in a project since a person last saw it (tasks done, blocked, unblocked, new scope, new conflicts) is counted from a marker that only that person moves, with an explicit "marcar como visto": opening a task or a project never hides news, nobody's visit hides news from anyone else, and with no marker the last 7 days are counted | CONFIRMED | `docs/tracking-improvement-plan.md` FEATURE-06, DEC-004 D3, Roadmap TASK-38, `apps/api/test/since-last-visit.e2e-spec.ts` |
| BR-018 | What changed in a person's projects reaches them in the app only, as a summary and not as one message per event: a person (never an agent) is sent, once a day or a week as they chose (weekly until they choose), one summary per project that has news, and never twice for the same day; the only per-event notifications are the ones a person acts on (assigned, reassigned, commented, blocked, unblocked, phase completed) | CONFIRMED | DEC-004 D3, Roadmap TASK-40, TASK-41, TASK-42, `apps/api/test/period-summary.e2e-spec.ts` |
| BR-019 | A risk signal is a rule that cannot be wrong about the data the app holds, and says why: a task in development that nobody holds, a task that depends on a blocked one, a task in development with no activity for more than the project's threshold, and an open task past its due date. The critical path is the longest chain of open tasks by dependency, and the semaphore of a phase, an epic or the project is red with a due date passed or a task blocked by a blocked one, amber with any other signal or a blocked task, green otherwise, and has no light when nothing is open; a light is always shown with its counts, never alone | CONFIRMED | `docs/tracking-improvement-plan.md` FEATURE-07, Roadmap TASK-43, `docs/risks.md`, `apps/api/src/modules/risks/risks.util.spec.ts` |
| BR-020 | The state of an active project is recorded once a day, and the past that was not recorded is rebuilt only when a person with `project.update` asks, from the tasks' dates alone: a rebuilt day says it is approximate, leaves empty what it cannot know (the count by status, what was blocked, the conflicts, the progress) instead of inventing it, and never replaces a day that was recorded | CONFIRMED | `docs/tracking-improvement-plan.md` FEATURE-08, Roadmap TASK-46, TASK-47, `docs/status-report.md`, `apps/api/test/snapshots-reconstruct.e2e-spec.ts` |
| BR-021 | The weekly status report of a project is built only from figures the app already computes (the progress, the snapshot of a week ago, the pace, the waits, the risks), says when it has no history to compare with instead of showing a zero, says a rebuilt figure is approximate, and is plain Markdown with no raw HTML: the titles of the tasks are escaped, so data never becomes formatting | CONFIRMED | `docs/tracking-improvement-plan.md` FEATURE-08, Roadmap TASK-48, `docs/status-report.md`, `apps/api/test/report.e2e-spec.ts` |

## Main flows

| Flow | Start -> outcome | Status |
|---|---|---|
| Create project | User registers a project (name, repo, docsPath) -> project appears in My Projects, docs are read | CONFIRMED |
| Browse own projects | A member opens My Projects -> the 50 newest of their projects, each with its summary, and "Mostrar N más" for the rest; there is no search of that list (ADR-029) | CONFIRMED |
| Comment on a task | A member of the project writes on the task page -> the comment shows there with its author and time; the assignee is notified; it lives in PM Hub only, in no document | CONFIRMED |
| Remove a member | Whoever holds `project.members.manage` presses "Quitar" on a member of the project header and confirms -> their roles there are revoked and their open tasks are left unassigned; nobody removes themselves from there (ADR-036) | CONFIRMED |
| Sync roadmap | Scheduled tick or manual "Sincronizar ahora" -> Roadmap.md/Agentslog.md parsed, tasks/log events reconciled into Postgres | CONFIRMED |
| A line leaves the Roadmap | The sync finds no row and no closing entry -> the task leaves the panels; the list shows it with the state `ELIMINADA`, where whoever may write tasks restores its row. A phase or an epic whose entry leaves with work still open goes the same way (listed in the Progress page, back when its entry returns, ADR-042); a finished one stays. The members are told once per run, by a count (GAP-80) | CONFIRMED |
| Assign & work a task | Task created/assigned -> moves PENDIENTE -> ASIGNADA -> EN_DESARROLLO -> QA -> TERMINADA on the Kanban | CONFIRMED |
| Normalize a long title | The sync reads a task whose title has more than 10 words -> it is queued; after the sync commits the configured LLM writes a short title and a description, the original is kept and shown on the task -> a failure is shown on the task with a retry; enabling the LLM (or saving a corrected key or model) does the same by itself for the titles that were waiting, in every project; every sync also tries a failed task again, up to three failures in a row, so the Roadmap ends adapted in the system with `Roadmap.md` untouched; the Kanban board shows a card with a title of more than 10 words as its first 10 followed by an ellipsis, with the whole title as a tooltip, as soon as the sync has read it and whether or not the LLM has answered | CONFIRMED |
| Conflict resolution | Sync or write-back detects contested/ambiguous state -> Conflict entity created, shown to an authorized user for resolution | CONFIRMED |
| Filter and export tasks | On the board or the list, a member picks filters, the status (column) among them -> "Exportar CSV" downloads exactly the tasks the filters keep, as a file a Spanish spreadsheet opens, with no cell that runs as a formula (`docs/board-views.md`) | CONFIRMED |

## Glossary

| Term | Meaning | Status |
|---|---|---|
| Actor | Polymorphic HUMAN or AI_AGENT participant assignable to tasks | CONFIRMED |
| Roadmap row | A line in a managed project's `Roadmap.md` (Active work / Near term / Blocked), correlated to a `Task` by opaque `externalId` | CONFIRMED |
| Agentslog entry | One append-only ledger entry in `Agentslog.md`, correlated to a Roadmap row via `TASK-ID` | CONFIRMED |
| SyncRun | One execution of the synchronization/reconciliation algorithm against a project's documents | CONFIRMED |
| Conflict | First-class record of a state PM Hub could not reconcile automatically, awaiting human resolution | CONFIRMED |

## Out of scope

- `Multi-tenant billing / paid plans`
- `OAuth sign-in to GitHub/GitLab/Bitbucket, and GitLab/Bitbucket Project Repository Providers (a local-filesystem provider and a token-based GitHub provider exist; brief §20)`
- `Real-time push of anything other than notifications (the notification push exists, Features.md GAP-26)`
