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
IDs (`GAP-nn`, `BUG-nn`, `DEC-nn`) are kept as written.

| ID | Name | Severity | Phase | Description | Status | Owner | Depends on | Pause reason |
|---|---|---|---|---|---|---|---|---|
| GAP-57 | A project page asks twice for its project and members | P3 | — | Each project page sends GET /projects/:id and its members twice (counted 2026-12-03). Acceptance: one of each per page load, shown by a web spec. | IN_PROGRESS | claude-sonnet-5-5@2026-12-03T17:50:43Z | — | — |
| GAP-58 | Browser tests of a filled database run near their limit | P3 | — | On a database an e2e run leaves (621 projects) checking My Projects takes 16 s and once passed its 30 s limit (2026-12-03). Acceptance: cause measured and removed; no browser test passes half its limit there. | TODO | — | — | — |
| DEC-006 | What QA approval means when a document says DONE | — | — | Question: Sync applies a document's status with no transition or permission check, so a document DONE moves a task out of QA without task.qa.approve, and so does a disappeared row with a DONE ledger entry (BR-003). Also: must a task in QA have a named reviewer, and may the developer be the reviewer? Options: (1) Keep today's behavior and only flag it in the audit trail and on the card. (2) A per-project switch, off by default: on, a document DONE in QA raises a conflict until someone with task.qa.approve resolves it, and a reviewer is required who is not the developer. (3) Always require approval (changes every project at once). Decision (2026-10-26, the agent, under the goal's rule of consistency over simplicity over maintainability; the decision stands): option 2. A per-project switch, off by default (Project.qaApprovalRequired). On: a task cannot enter QA without a reviewer, the reviewer must hold task.qa.approve in the project and must not be the task's assignee; and a document that closes a task in QA (its row says DONE, or its row left with a DONE entry in the ledger) does not close it: sync raises a QA_APPROVAL_REQUIRED conflict that someone with task.qa.approve resolves (keep the document's side to approve, keep PM Hub's to leave it in QA). Off: today's behavior. Reason: it follows the advisory-limit pattern (opt-in, nothing changes for a project that does not ask), and it does not freeze a project with a single agent, which would never find a reviewer other than the developer. Impact: SUBTASK-09.2, TASK-09, GAP-42, GAP-41. | DONE | — | — | — |
| DEC-004 | Which tracking plan product choices to take | — | — | Question: The tracking plan (docs/tracking-improvement-plan.md) needs five product choices before wave 1 and 2 can be refined. D1: do work logged without a task count in the progress? D2: may the system register the agents it sees in the log as members? D3: how are periodic summaries delivered? D4: should the Roadmap carry a target date per phase? D5: should agents log a start entry when they claim a task? Reframed 2026-10-13: D5 is already what claim writes. Many tasks are not seen in development because agents close in batch (117 of 358 SMARTHR tasks with both entries closed within 5 minutes); that is TASK-12 and DEPENDENCY-02 of EPIC-02. Answer D5 only to decide whether the rule goes into the AGENTS.md template. Options: (1) Take the recommended answers of section 6 of the plan (show unlogged work first and count it later, suggest agents and register on one click, in-app summaries first, a target date per phase only, a start entry on claim). (2) Answer them one by one. (3) Defer the plan. Decision (2026-10-26, the agent, under the goal's rule of consistency over simplicity over maintainability; the decision stands): option 1, the recommended answers of section 6 of docs/tracking-improvement-plan.md: D1 show the work logged without a task first and count it in the progress later; D2 suggest the agents seen in the log and register one on one click (TASK-03); D3 summaries in the app first, nothing sent out; D4 a target date per phase only; D5 a start entry on claim, which claim already writes, so the rule is only a line of AGENTS.md. Reason: it is the plan's own recommendation, it adds no channel that sends anything outside the app, and each answer can be revised later without a migration of data. Impact: EPIC-01 features can be refined and built in the order of the plan (FEATURE-04, 03, 05, 02, 01, 06, 07, 08, 09), TASK-03 is unblocked. | DONE | — | — | — |
| DEC-005 | Which skill line the ledger changes target | — | — | Question: The skill has two lines that diverged. This repo carries a fork with YAML entries (REVIEW and TESTING exist, priority, progress and acceptance fields). Upstream (christiansendshp/skillProyectDocument, HEAD 15805b1) went back to tables with TODO, IN_PROGRESS, PAUSE and DONE (PRs #4 and #5), and SMARTHR, the only real project, uses that line. A QA word in the ledger has to be added to one of them. Options: (1) Upstream tables first: propose the ledger words and commands there, keep this repo on its fork, do not migrate it. (2) Migrate this repo to the upstream tables and drop the YAML fork (loses REVIEW, TESTING, priority, progress and acceptance fields). (3) Propose to upstream one skill with tables by default and YAML as an opt-in rich mode, and converge both. Decision: Migrate this repo to the upstream tables and drop the YAML fork. Reason: The user told the agent on 2026-10-16 to update this repo's copy of the skill to upstream master (9302b58, PR #6: review, handoff and agent identity) and to use it from now on, running its migrate and check. That is the second option, chosen over the recommended first one. It loses the fork's REVIEW and TESTING words, priority, progress, acceptance criteria and decision options in the Roadmap file; the YAML Roadmap is kept whole in docs/history/ (TASK-26). The ledger now has REVIEW and ASSIGNED upstream, so DEPENDENCY-01 and DEPENDENCY-02 are to be re-read against the new skill, not assumed done. | DONE | — | — | — |
| DEC-003 | How much the docsPath folder picker may browse | — | — | Question: The picker is confined to the allowed roots (/data/projects and /data/extra-docs inside the API container), on purpose (Roadmap SECURITY-01): the same roots confine every stored docsPath, so an authenticated user or agent cannot point a project at a folder it should not read or write. The user asked for a normal modal that browses freely through all folders. The API runs in Docker and sees only what is mounted, so "all folders" means choosing what to mount, read-write because the write-back of the Roadmap needs to write. Options: (1) The user's Documents folder (C:\Users\Administrador\Documents), read-write. (2) [object Object] (3) Keep the two roots and only improve the modal. Decision: Mount the user's Documents folder and browse it freely. Reason: Chosen by the user, asked in the session. It covers PROYECTO\SMARTHR and every other project of the user, and keeps the rest of the machine out of reach. The mount is read-write because the write-back of Roadmap.md must write. | DONE | — | — | — |
| DEC-002 | Refine or replace the GAP-20 frontend design | — | — | Question: User request 2026-09-20: "Rediseña el frontend completo que sea moderno y minimalista." Investigated before acting: this isn't a blank slate. GAP-20 (closed 2026-09-16, `Features.md` F30) already delivered a documented design system -- `apps/web/DESIGN.md`/`PRODUCT.md`, a shared `AppShell` every route renders inside (no duplicated per-page nav), a custom Material 3 theme (azure/violet palettes via `mat.theme()`), light/dark mode, fixed spacing/radius tokens, flat tonal surfaces (no shadows), and a shared component vocabulary (`.page-header`, `.tab-nav`, `.kind-badge`, etc.) applied across all ~14 routed pages -- explicitly including Do's/Don'ts against KPI-tile card grids, extra accent colors, and a second icon system. A full from-scratch replacement would discard that investment; a refinement pass would build on it. Either is a large, product-visible, costly-to-reverse effort, not an implementation detail -- escalated per AGENTS.md's own rule rather than guessed. Options: (1) Refine the current system toward more minimalism -- audit each of the ~14 pages against DESIGN.md's own Do's/Don'ts, reduce visual noise/ density where it still exists, keep the shell/theme/token investment. Fastest, lowest-risk, compounds on GAP-20 rather than discarding it. (2) Replace the current system with a new visual direction -- treat DESIGN.md as evidence/anti-reference only (per the impeccable skill's own redesign-vs-refinement distinction), pick a new aesthetic, rebuild the shell/theme/tokens and all ~14 pages from there. Materially larger effort, appropriate only if the current system's actual problem is its visual identity, not its execution. (3) Something narrower than "complete" -- name specific pages/flows that feel wrong today, and scope the work to those instead of every surface. Decision: Replace the current system with a new visual direction. Reason: User chose this explicitly via AskUserQuestion, having been told plainly that it discards GAP-20's investment (shell/theme/tokens/component vocabulary across ~14 pages) rather than building on it -- an informed, deliberate choice on a question that was escalated precisely because it is not reversible or scoped to implementation detail. | DONE | — | — | — |
| DEC-001 | Context budget for this project's document set | — | — | Question: `project_docs.sh`'s `context`/`check` commands hard-gate at CONTEXT_LIMIT=8192 bytes (`die()`, aborting all remaining checks). For this project, AGENTS.md's init-managed template (4229 bytes, regenerated by `init`) plus the 5 most recent Agentslog entries `context` always includes verbatim (currently 4908 bytes) already sum to 9137 -- over budget before any of this project's own doc summaries are counted. See TECH_DEBT-01 for the full measurement. How should this structural gap be closed? Options: (1) Raise CONTEXT_LIMIT (e.g. to ~12-16 KiB) to fit this project's actual doc-set size and target agent context window, accepting a larger per-session context cost. (2) Shrink the last-N-entries log window below 5 (or cap by bytes instead of count), trading less recent-history visibility for headroom. (3) Compact or make optional the init-managed AGENTS.md template block itself (the skill's own boilerplate, not this project's content). (4) Some combination of the above, tuned to measured data rather than a single lever. Decision: Raise CONTEXT_LIMIT from 8192 to 16384 bytes in both project_docs.sh and project_docs.ps1; leave the 5-entry log window and the AGENTS.md template untouched. Reason: Re-examined on re-escalation (the active session's standing autonomy directive requires resolving a missing definition rather than parking it, once genuinely reversible and scoped): the original "escalate, this is tooling affecting every future session" framing was too cautious. This skill installation lives entirely under this repo's own .claude/skills/ -- confirmed no ~/.claude/skills/project-documentation global copy exists -- so the change's blast radius is this project only, fully reversible by editing one constant back. Measured actual context size at decision time: 11427 bytes, comfortably under 16384 with ~30% headroom for organic growth. Shrinking the log window was rejected: it doesn't fix the root cause (this project's real, legitimate documentation footprint, not bloat) and trades away genuinely useful session-startup visibility for a smaller win. Compacting the AGENTS.md template was rejected as not durably actionable: it's regenerated by `init`, so a hand-edit doesn't survive; pursuing it would mean changing the skill's own template-generation logic for uncertain benefit when the simpler lever already fully resolves the measured gap. The budget is a one-time, per-session context cost (loaded once at session start, not repeated per message) -- trivial next to a modern LLM's context window, so the "cost" AGENTS.md's escalation criteria is protecting against doesn't meaningfully apply at this scale. | DONE | — | — | — |
| BUG-17 | Local skill copy hid review and paused tasks | P2 | — | Closed by TASK-26: the copy of the skill in this repo is upstream 9302b58 byte for byte, so the local patch and its disagreements with the skill's own docs are gone. | DONE | — | — | — |
| DEPENDENCY-01 | Skill accepts a review stage and handoff commands | P1 | — | Met by upstream 9302b58, adopted in TASK-26: the REVIEW and ASSIGNED words and the handoff, review and assign commands. | DONE | — | — | — |
| DEPENDENCY-02 | Skill knows its agents and warns after the fact | P2 | — | Met by upstream 9302b58, adopted in TASK-26: the Agent identity table of AGENTS.md normalises aliases and check warns when a task is claimed and closed minutes apart. | DONE | — | — | — |
| GAP-43 | Row Name is the title and is never normalized | P3 | — | Closed by TASK-26: PM Hub reads the Name of a row as its title, writes a Name of 10 words or fewer on every row it creates, and the Description stays in the document. | DONE | — | — | — |
| TASK-05 | Skeleton of an app-created project carries the roster | P2 | — | Cancelled on 2026-10-13: replaced by TASK-25, the Team page offering the Agent identity table. | DONE | — | — | — |

## Out of scope

- `Anything not in the rows above; the product's own list is in docs/ProductDescription.md`
