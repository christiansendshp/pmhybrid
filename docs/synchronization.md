# Synchronization

How PM Hub keeps a managed project's documents (`Roadmap.md`, `Agentslog.md`)
and PostgreSQL coherent in both directions, per brief §11-12, §26. Parsing
mechanics (table discrimination, status/owner mapping) live in
`docs/roadmap-parser.md`; this document covers the reconciliation algorithm
and write-back that consume the parser's output.

## Trigger

- **Scheduled**: a `@nestjs/schedule` minute tick checks every active
  `Project` whose latest `SyncRun` started at least `syncIntervalMinutes` ago
  (a project has no `lastSyncedAt` of its own: the time comes from its runs),
  lengthened by the backoff after failures (below).
- **Manual**: `POST /projects/:id/sync` ("Sincronizar ahora", brief §11), by a
  member who holds `task.write` (Roadmap BUG-26).
- **Webhook** (Roadmap GAP-29, brief §27/§29): `POST /webhooks/github`
  verifies GitHub's `X-Hub-Signature-256`, then syncs every `Project` whose
  `docsPath` names the pushed repository (see `docs/permissions.md`'s
  "GitHub webhook trust boundary" for the auth model) — a `push` no longer
  waits for the next scheduled tick. To wire one up: on the GitHub repo,
  Settings -> Webhooks -> Add webhook, Payload URL
  `https://<api-host>/webhooks/github`, **content type
  `application/json`** (not "urlencoded" — that puts the payload in a
  `payload` form field instead of the JSON body, which passes signature
  verification but silently never matches a project, logged as a warning),
  secret matching the API's `GITHUB_WEBHOOK_SECRET`, "Just the push event."
  The response only reports how many projects matched — it does not wait
  for their sync to finish (GitHub's own delivery timeout is short, and a
  `GIT_PROVIDER_TYPE=github` sync makes several sequential GitHub API
  calls); check that project's own sync-run history for the outcome, same
  as a scheduled or manual run.

All three paths call the same `SynchronizationService.runSync(projectId, trigger)`, with `trigger` recorded on the resulting `SyncRun` (`SCHEDULED`/`MANUAL`/`WEBHOOK`). The scheduled path can be switched off with `SYNC_SCHEDULER_ENABLED=false`; the e2e suite does, and triggers sync explicitly.

## Concurrency guard

The whole run is wrapped in `pg_advisory_xact_lock(hashtext(projectId))`, so
the write-back path (below) blocks on the same lock instead of racing a
scheduled sync for the same project: a second run waits for the first. The `SyncRun`
is created `RUNNING` inside the run's own transaction, so nothing else sees it
running, and a crash rolls it back with everything else — there is no stale
`RUNNING` row to time out. The failed run is written afterwards, outside the
rolled-back transaction, so the history still says what happened.

## Per-run algorithm (Documents → Postgres)

1. Insert a `SyncRun` row (`RUNNING`).
2. For each `DocumentKind`, read via `ProjectRepositoryProvider.readFile`,
   hash the content, compare to `Document.lastKnownHash`. Unchanged → skip.
   Changed → insert a `DocumentRevision`, update `Document`. The rules document
   (`AGENTS_RULES`) is `docs/Agents.md` when there is one and otherwise the
   repository-root `AGENTS.md` the latest skill uses (Roadmap GAP-37c); the
   `documents/agents-rules/raw` view reads the same way, and a project with
   neither still gets its 404.
3. Parse `Roadmap.md` into rows per table (ACTIVE/NEAR_TERM/BLOCKED — see
   `docs/roadmap-parser.md` for the discrimination rule) and `Agentslog.md`
   into entries (see below).
4. **New rows** (`externalId` not yet known for this project) → create
   `Task(sourceOrigin=ROADMAP, externalId=row.id, roadmapTable=..., ...)`
   with fields mapped per the row's table type. A row that first appears only
   in Blocked (no prior Active/Near-term history) gets `status=PENDIENTE`
   (documented default — there is no other status source for it), with null
   `dependencies`/`acceptanceCriteria` until a later Active/Near-term
   appearance backfills them.
5. **Existing rows still present** — first compare the row's content hash
   with `Task.lastSyncedContentHash` (the last known external version of the
   row, set on creation-from-row, on every reconcile and after every
   write-back). **Equal → skip the reconciliation of the row's fields**: the
   document did not change, so any difference from the task is a local edit that
   must stand. What does not depend on the fields still runs for every row: a
   task without a table gets it back, conflicts that stopped being true close,
   the owner is resolved to an assignee, an unrecognized status is checked, the
   dependencies and (for a YAML document) the hierarchy are reconciled. The
   fingerprint (`rowContentHash`) covers the id, the table, the outcome, the
   acceptance check, the raw status text, the raw owner, the raw `Depends on`,
   the blocker and the needed decision, and — for a YAML entry — its type,
   priority and progress; not the parent, the pause reason or the parsed owner.
   Step 2's "unchanged → skip" only skips recording a revision: the Roadmap is
   parsed and reconciled on every run. Otherwise diff mapped fields against the
   incoming row:
   - Table membership changed → update `Task.roadmapTable`, write
     `AuditEvent(operation=ROADMAP_TABLE_CHANGE)`. This is the _entire_
     mechanism for tracking "which table a row sits in is itself a status
     signal" (brief's blocked-tasks metric) — no separate table or column is
     needed beyond this audit trail plus the current `roadmapTable` value.
   - `Task.blockedSince` (Roadmap TASK-31) is the time a sync read the row into BLOCKED. It is
     set once when the table becomes `BLOCKED` (a new task read there included), kept while the row
     stays and whatever its cells say, and cleared when the table is anything else, `null` included (a
     row that left, or a conflict settled that way), so a task that comes back has a new one. The
     column was filled for the tasks blocked when it was added from the audit trail's last
     `ROADMAP_TABLE_CHANGE` into BLOCKED, else from the task's creation: approximate, since the trail
     only knows what a sync saw. The cards and the task page say how long.
   - A row **in** BLOCKED (on the move in, and again whenever it changes) → set
     `blockedReason`/`neededDecision` from the row (the blocker text, cleared
     when it goes). **Do not clear** `status`/`dependencies`/`acceptanceCriteria`
     — the old Blocked table's column set doesn't carry those fields, but
     Postgres retains the last-known values so they're not lost while blocked.
     A blocked row that does carry columns reconciles them: a YAML `BLOCKED` entry
     its title, and a `PAUSE` row of the latest skill's tables (`BLOQUEO` or
     `ESPERA_RESPUESTA`, which reads as blocked) all of its cells, its `Depends
on` included. A row first seen in the Blocked table is created `PENDIENTE`,
     titled with its id when it has no title.
   - Moving **out of** BLOCKED → clear `blockedReason`/`neededDecision`;
     status/dependencies/acceptance are present in the row again, apply
     normally.
   - **Per-field conflict check**: query `AuditEvent` for
     `entityType=Task AND entityId=task.id AND origin IN (UI, API) AND occurredAt >
task.lastSyncedAt` (an agent's API-key edit contests a document change exactly
     like a person's; a task never synced counts from the beginning of time),
     collecting the field names touched in `newValue`.
     Intersect with the fields the incoming row is about to change.
     - Non-empty intersection → create
       `Conflict(kind=CONCURRENT_FIELD_EDIT, localVersion=<contested fields
from DB>, externalVersion=<contested fields from row>)`; apply only the
       non-contested fields.
     - Empty intersection → apply everything.
   - UI edits reach this check because every task mutation audits exactly
     the fields it changed (`PATCH` included), never unchanged ones: an
     assignment audits `status` only when it moves the task from `PENDIENTE`
     to `ASIGNADA`, not on every assignment.
   - Always store the new `lastSyncedContentHash`, so an already-raised
     conflict is not raised again for the same document. Advance
     `lastSyncedAt` (the start of the UI-edit window) only when nothing was
     contested — otherwise a later document edit to a still-contested field
     would be applied silently.
   - Applied document fields are audited as
     `AuditEvent(operation=ROADMAP_FIELD_UPDATE, origin=ROADMAP)`; a row seen
     for the first time as `AuditEvent(operation=CREATE, origin=ROADMAP)`.
6. **Disappeared rows** — a known `externalId` not present in this parse. This
   is the core hazard: `Roadmap.md` _removes_ completed rows rather than
   marking them done, so a naive parser would report every completion as a
   deletion (forbidden by brief §12: "no sobrescribir silenciosamente cambios
   externos" and never silently deleting).
   - Query `AgentLogEvent` for `taskExternalId = task.externalId AND
statusWord IN terminalSet` (`terminalSet = ["DONE"]`, the exported
     `TERMINAL_STATUS_WORDS`, a constant kept in one place so another word can be
     added, not a setting). Only the task's id and the status word are compared.
   - **Never filter on `timestampFromLog`** — it's an untrusted,
     agent-authored clock. A terminal entry is terminal regardless of what
     time it claims to have been written.
   - If the hot `Agentslog.md` shows a rotation pointer (a `## Previous
segment` section with an archive path + SHA-256), ingest the referenced
     archived segment first (verifying its hash), so a `DONE` entry that
     rotated out of the hot log _before_ the row vanished from `Roadmap.md`
     is still found. The archive path is tried as written and then without
     a leading `docs/`, because the latest skill's rotate writes it from the
     repository root (`docs/history/Agentslog-….md`) while the project's
     files are read from its docs folder, where it is `history/…` (Roadmap
     BUG-09); a hash that does not match still means the archive is not read.
     Line endings are the one difference that does not count (Roadmap
     GAP-51): git may turn LF into CRLF between the hashing and the reading,
     so the archive is also accepted when its text, with every ending LF or
     every ending CRLF, has the hash. This repository also pins its ledger and
     its archives to LF (`.gitattributes`).
   - **The word is the one the agent wrote.** The latest skill writes the task's
     Name after the status (`DONE | Name`); the parser reads the word before it,
     and a word stored with its Name by an earlier version is made the word
     again at the start of every sync (`normalizeStatusWords`), before the
     terminal check — an entry stored whole was never terminal, and the task its
     `done` closed stayed open (Roadmap BUG-18).
   - **Found** → `Task.status = TERMINADA`, `roadmapTable = null`,
     `AuditEvent(operation=COMPLETE_VIA_ROADMAP_REMOVAL, origin=SYNC)`. The
     skill's `done` takes the row out and then writes the entry, so a sync
     between the two removes the task (below); the entry that follows brings it
     back, done. A disappeared-row conflict an earlier version left open closes
     itself the same way (reason "the ledger now confirms the task is done").
   - **A task in QA, in a project that requires QA approval** (Roadmap GAP-41,
     DEC-006; `Project.qaApprovalRequired`) is **not** completed by a `DONE` entry or
     by a row that says `DONE`: a `QA_APPROVAL_REQUIRED` conflict is raised once, and
     the task stays in QA until someone who holds `task.qa.approve` resolves it. The
     conflict closes itself if the document stops saying the task is done or the
     task leaves QA. With the switch off, which every project starts, the
     document's word closes the task as before.
   - **Already done** → a task that is `TERMINADA` when its row goes (the
     document said `DONE`, or it was approved here) has nothing to confirm: its
     `roadmapTable` is cleared with an `ROADMAP_TABLE_CHANGE` audit event and no
     conflict is raised.
   - **Not found** → the task is **removed** (Roadmap GAP-77, ADR-041): a soft
     delete with `removalCause = ROADMAP`, `roadmapTable` null and
     `AuditEvent(operation=DELETE, origin=SYNC)` giving the reason. It leaves
     every view and is listed as `ELIMINADA`; whatever conflict was open about
     it closes itself. Never a database delete, in either branch. See "Removed
     rows, and rows that come back".
7. Finalize the `SyncRun` (`SUCCESS`/`PARTIAL`/`FAILED`) with a `summary`
   jsonb of counts (documents changed, tasks created/updated, table changes,
   completed-via-removal, tasks removed and restored, conflicts raised and closed, assignees updated,
   dependencies linked and removed, and — for a YAML or headed document — phases and
   epics synced, removed and restored, tasks placed and structural tasks retired), the `entryErrors` and
   the `skippedCycles`. `PARTIAL` means the run finished but left something for a
   person: a conflict, a Roadmap entry it could not read, or a dependency loop it
   did not link.

### Removed rows, and rows that come back (Roadmap GAP-77)

A line of the Roadmap that is gone, with no `DONE` entry, takes its task out of
the system's panels: the board, the dependencies, the timeline, the waiting list,
the progress, the pace, the risks, the report, the workload and the dashboard
leave it out, and its own page answers 404. It is still there to be listed: the
list view and `GET /task-table?status=ELIMINADA` show the removed tasks, with
what removed each (the Roadmap or a person) and the status it had, and the CSV
export writes `ELIMINADA` as their status. `ELIMINADA` is no value of
`Task.status`: a removed task keeps the status it had (BR-002 writes that enum
into documents). The project page's last-sync line says how many tasks a run
removed and restored, when it did either.

**What is never removed.** A task with no `roadmapTable` (it never had a row, or
a person kept it without one), a task with no Roadmap id, a task already
`TERMINADA` (taking a finished row out is housekeeping), an entry the run could
not read (it counts as seen), and everything when `Roadmap.md` is empty (below,
"Keeping the list honest"). A changed id is the old task removed and a new one
created.

**What removal takes down.** Dependencies of other tasks on it go back to being
the outside reference the document wrote, which counts as waiting; its subtasks
stand alone (the audit event names them). Its assignee, assignments, own
dependencies and comments stay with it. No sync links a dependency or places a
subtask under a removed task.

**Coming back.** The task is restored (`AuditEvent(operation=RESTORE)`,
`summary.tasksRestored`) when its row appears again, or when a `DONE` entry
arrives for it, which also completes it (or, for a task in QA in a project that
requires approval, asks someone who can approve). It keeps its status and its
assignee, except an assignee who is no longer an active member: an unfinished
task is then unassigned, and `ASIGNADA` becomes `PENDIENTE`. Its subtasks go back
under it unless they have another parent by now, waiting dependencies are linked
again, and its row is reconciled onto it from scratch. A removed task whose line
returns as a phase or an epic is no longer listed as removed.

**By hand.** `POST /projects/:projectId/tasks/:taskId/restore-row` (`task.write`;
400 for a task a person removed, 404 for one that is not removed) restores the
task and writes its row back with the task's own data: the title as its `Name`
(and, where the table has a `Description`, as that too), the acceptance check, the
status in the document's vocabulary, the owner and the dependencies, into Active
work, the way a task created in PM Hub is written (write-back trigger
`RESTORED`). The ledger gets no entry. What PM Hub does not hold is the row's own
`Description`: a person puts the detail back if it had any.

**A task a person removed** in PM Hub (BR-010) never comes back this way: sync
skips it, whatever the document says.

A removal raises no conflict. It does send one notification, `ROADMAP_ROWS_REMOVED`
(payload `{ syncRunId, tasksRemoved, structureRemoved }`), to every active member
except whoever ran the sync, and only when the run removed something: one for the
run, however many rows left, because a merge that drops rows is what somebody has
to notice (Roadmap GAP-80). The count is of removals made by that run, so a run
that finds the same rows already gone says nothing. The run's summary and the
removed list say which rows left.

### The Description cell (Roadmap GAP-79)

In a table that has a title of its own (`Outcome` or `Name`), the `Description`
cell is the task's description. A task created from the row takes it. The
description is only read, never written to the document, so a task that differs
from the cell is a local edit that stands, not a difference to settle: sync keeps
the cell as it last read it (`Task.documentDescription`, outside the row's
fingerprint) and acts only when the cell itself changes:

- the task has no text, the one the system generated, or still what the cell said
  before: it follows the cell, audited as a `ROADMAP_FIELD_UPDATE`;
- its text was changed in PM Hub since the cell was read (a row whose cell was
  empty counts as read: the first thing the document later says there is news): a
  `CONCURRENT_FIELD_EDIT` conflict (once per change of the cell), and the local
  text stays until someone settles it. `KEEP_EXTERNAL` puts the cell's text on the
  task; `KEEP_LOCAL` and `MANUAL_EDIT` write nothing to the cell, as with
  `rawOwner`. The conflict closes itself when the cell comes back to what the
  task holds;
- a cell read for the first time (a task from before sync read it, or a task
  created in PM Hub with text) never replaces text the task already has: it is
  only remembered, and protects that text from then on.

What the cell does not say changes nothing: an emptied cell (`—`), a cell that
repeats the title or the title as it was before normalization (what PM Hub writes
beside a `Name`; it is remembered, so renaming the task in PM Hub, which leaves
the old title in the cell, does not turn that title into a description), a table
whose `Description` is the title. YAML entries have no such cell and are not
affected. Remembering a cell does not touch the task's `updatedAt`, and the task
follows a cell only if its text is still the one judged (a person's edit that
lands first is not overwritten).

### Phases and epics that leave the Roadmap (Roadmap GAP-78)

A phase or an epic made from a Roadmap entry (it has an `externalId`) whose entry
or heading is no longer in the document is judged once, in the run that first
finds it gone (`entryLeftAt`), after every row of that run is settled:

- **Kept** when the ledger has a `DONE` entry for its id, or when at least one
  task that counts towards progress hangs from it and all of them are
  `TERMINADA` (the skill takes a finished entry out of the file). It is not judged
  again while its entry stays away, so work opened under it later does not
  remove it; once its entry has been back, the next absence is judged afresh.
- **Removed** otherwise: a soft delete (`deletedAt`), audited as a `DELETE` by
  `SYNC` with the reason "its entry left the Roadmap". What hung from it is let
  go: a phase's tasks and epics, an epic's tasks and templates, with their ids in
  the event (`detachedTaskIds`, `detachedEpicIds`, `detachedTemplateIds`).
  Nothing lists it, opening it answers 404, and a task or a template cannot be
  pointed at it (400). `GET /projects/:projectId/phases?removed=true` and the same
  on `epics` list the removed ones, and the Progress page names them apart.
- **Brought back** when its entry returns, when a `DONE` entry for it arrives, or
  when the work it held (the tasks its removal event names, and those of its
  epics) is all `TERMINADA` since, as when the last row left before its closing
  entry was written, or an approval in QA came late: `deletedAt` is cleared
  (`RESTORE` by `SYNC`, `summary.structureRestored`) and what the removal event
  names goes back, except what has been put elsewhere by then. A restored one is
  kept: it is not judged again until its entry has been back.
- **Never removed:** a phase or an epic made in the app (no `externalId`), one
  whose entry the run could not read (it counts as there), and every one when the
  document states nothing at all (no row, no heading, no unreadable entry): that
  is a file emptied or cut short, not a Roadmap that dropped its phases.

The run's summary counts them in `structureRemoved` and `structureRestored`.

### Unreadable Roadmap entries and failed runs (Roadmap BUG-05)

- **One bad entry no longer fails the run.** Sync reads the Roadmap
  tolerantly (`docs/roadmap-parser.md`): the readable entries reconcile as
  usual; each unreadable one is listed in `summary.entryErrors` as
  `{ id, line, reason }` (capped at 50) and its task is left exactly as it
  was. Its id counts as _seen_, so the disappeared-row sweep (step 6) never
  completes or removes it — it did not disappear, it was not
  understood. A standing entry error is not a "change": it does not put every
  idle scheduled tick into the audit log.
- **Notifications are per change, not per run.** `ROADMAP_ENTRIES_INVALID`
  (payload `{ syncRunId, count, entries: [{ id, reason }] }`, at most 5
  entries) is sent only when the set of unreadable entries differs from the
  previous completed run's; a `SYNC_FAILED` identical to the previous run's
  is recorded in the history but not notified again. A run that fixes
  everything and one that later breaks again are different news.
- **A failed run says what to fix.** The persisted `summary.error` is one
  line, bounded to 300 characters, with no filesystem paths and no yaml code
  frame. A problem in the project's own documents or docs folder (an
  unterminated fence; a missing/unreadable folder) answers **422** with that
  message; any other failure keeps its own status (a DB outage stays a 500).
- **Scheduled retries back off.** Each consecutive `FAILED` run doubles the
  wait before the next scheduled attempt, up to 16 × the project's
  `syncIntervalMinutes`. The streak is the run of `FAILED` runs at the head of the
  project's history, a failed manual run included, so any run that does not fail
  (manual or scheduled) resets it.

### Owner and assignee (Roadmap GAP-35a)

The document's owner is resolved to a project member and becomes the task's
`assigneeActorId`; PM Hub's assignments are written back. Both directions
share one rule set, so they cannot disagree.

**Which field names the assignee.** In the per-entry format (schema §11) an
agent is `executor: AI` + `assigned_agent`, and that wins over `owner`, which
stays the _accountable_ person. Without an agent, `owner.name` is the
assignee. `owner.type` (`HUMAN`, `AI`/`AI_AGENT`) narrows the match to a
person or an agent; an `owner` with no type, and the old tables' Owner cell,
search both.

**Resolution.** By display name — or, for an agent, by its ledger name or any of
its aliases (Roadmap TASK-02) — case, surrounding and repeated whitespace
and Unicode composition ignored; accents are _not_ folded — among the
project's _active_ members with an active actor. Exactly one actor matching
(two names of one actor count once) resolves.
None, or more than one, leaves the assignee alone and the raw owner intact:
never an arbitrary pick, never an unassignment (a document that names nobody
does not unassign either). Resolution runs on every sync for every row, not
only when the row's content hash changed, because it also depends on who is a
member _now_: an owner that named nobody at the last sync is picked up once
that member is added. Resolving never writes to a document.

**A removed member leaves the owner** (Roadmap GAP-63, ADR-034). Removing a
member takes their name out of the row of each open task they held, under
whichever of their names it uses (display name, ledger name or alias): the Owner
cell of the tables, or the `assigned_agent` or `owner` field of an entry that
names them. A row that already gives the task to somebody else is left, and so
are `executor` and anybody else the entry names, so an accountable `owner` it
keeps is read as the assignee at the next sync. The Agentslog is not rewritten.

`GET /projects/:projectId/unresolved-names` lists what could not be resolved, with a
count each and the reason (`UNKNOWN`: no one answers to it; `AMBIGUOUS`: two do): the
owners of the Roadmap's rows that resolved to no member, and the names of the
Agentslog's entries that no agent answers to. A name that does resolve but is not applied
yet (the next sync does) is not listed, and neither is a person's: PM Hub signs the entries it writes
with the display name of whoever acted, so no agent is missing for it (Roadmap BUG-38). A name
agents answer to as well stays listed, as ambiguous.

A ledger name carries, besides its entries, how many different tasks they are about and when it was
first and last seen (the agent's own clock, Roadmap TASK-03); spellings that differ in case or
spacing are one name, written as the ledger spells it most. The same list is
`GET /projects/:projectId/agents/unregistered`, for a person to **register** one: `POST` on it with
the name creates the AI agent with that name as display name and alias (so renaming it keeps the
link), makes it a member of the project, relinks the entries at once, and is audited three ways
(`CREATE` of the agent, `MEMBER_ADD`, `AGENT_REGISTERED_FROM_LEDGER`). Nothing registers a name by itself
(Roadmap DEC-004, D2), only a name that list holds can be registered (it is no second way to create an
agent), a name that two agents answer to is refused, and a name that looks like a credential never
becomes an agent.

**The claim time follows the owner cell.** When a row's owner cell changes, `rawOwner`
and `ownerClaimedAt` change with it in the same transaction, with the same
`ROADMAP_FIELD_UPDATE` audit event: a task taken over by another agent, or claimed again
by the same one, does not keep the claim time of the one before, and a cell with no
timestamp clears it. A row whose owner cell did not change is not touched.

**Applying it.** A task with no assignee gets the document's owner. A task
with a _different_ assignee keeps it if the document's owner is what it was at
the last sync (`rawOwner`) — the difference is an assignment made in PM Hub.
If the document's owner changed, it applies, unless the assignee was also
changed in PM Hub and the document does not reflect that (its owner at the
last sync is not the local assignee) and a person or API client changed it
since — then it is a `CONCURRENT_FIELD_EDIT` on `assigneeActorId`. Resolving
that conflict applies the chosen assignee like any reassignment: it needs
`task.assign` (`task.reassign.locked` once EN_DESARROLLO), the assignee must
be an active member, and it leaves a `TaskAssignment` row and an audit event.
A document-side assignment leaves a `TaskAssignment` row too, with the
assignee as `assignedBy` (the model requires one and the document has no
actor; a claim is the closest fit) and the reason "Assigned by the Roadmap
document".

**The EN_DESARROLLO lock.** It restricts who may reassign _in PM Hub_. It does
not stop the document: an agent claiming a task edits the document, usually
together with the status. A document-side owner change therefore applies to a
locked task; if the UI reassigned it too, that is the conflict above.

**Status is untouched.** Assigning from the document does not move a
`PENDIENTE` task to `ASIGNADA`; the document's own status wins.

**Write-back.** Every `assign()` in PM Hub (not only a locked reassignment)
rewrites who the entry names, as _one_ form: an agent sets `executor: AI` +
`assigned_agent` and leaves `owner` alone; a person sets `executor: HUMAN`,
`owner: {type: HUMAN, name}` and removes `assigned_agent` — a stale
`assigned_agent` would win on the next read and hand the task back. (The
schema has no field for a human performer other than `owner`, so assigning a
person replaces the accountable owner; that is the mapping the reader already
used.) The old tables get the Owner cell (`Name@timestamp` for an agent, the
bare name for a person), and Near term rows, which have no Owner column, are
left alone. No Agentslog entry is appended for an ordinary assignment. The
usual drift rule applies: if the document changed since PM Hub last saw it and
its owner is no longer the pre-edit assignee, the write is deferred
(`WRITE_BACK_DEFERRED`) and sync contests it. An assignment that moves the task
from `PENDIENTE` to `ASIGNADA` writes that into the row's Status cell in the same
write (see "Field edits"), so the row records the whole assignment: an agent that
then starts the task in the document is not contested (Roadmap BUG-29).

### Type, priority and progress (Roadmap GAP-35c)

An entry of the YAML format says what it is (`type`), how urgent (`priority`) and
how far along (`progress`). The table formats have no such columns, so all of
this applies to entries only, and a row of a table leaves the three as they are.

- **Type** is stored as `Task.entryType`, upper-cased, and never derived from the
  id, which is opaque (ADR-001). It is a string rather than an enum because the
  taxonomy is extensible per project. It tells a decision, an epic or a bug apart
  from a task, and the task detail shows it.
- **Priority** maps one to one between the schema's `P0`-`P3` and the app's
  `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`. A document that spells its priorities as
  words (`priority: HIGH`) is read the same way and written back in its own
  words. A value with no level in the app (`P9`, `urgent`) is ignored, not
  guessed at.
- **Progress** is a whole percent from 0 to 100; anything else is ignored. A task
  that has subtasks takes its progress from them (`docs/domain-model.md` rule 2),
  which the API already enforces on an edit, so the document's figure for such a
  task is not stored.
- **Reading is additive.** An entry that states a value sets it; an entry that
  does not, or states one that is ignored, leaves it as it is. Taking a priority
  out of the document therefore does not clear it in PM Hub.
- **They are part of the row's fingerprint** (`rowContentHash`), so a document edit
  that changes only one of them is seen. A table row has none, and is
  fingerprinted exactly as before, so its stored hash stays valid.
- **They are contested like any field.** A document change and a PM Hub edit of
  the same priority or progress since the last sync raise one
  `CONCURRENT_FIELD_EDIT`; resolving it in favour of PM Hub writes the value into
  the entry, as for the other fields.
- **Writing.** Editing either in PM Hub writes it into the entry (the resolved
  notation, `priority: P1`, `progress: 40`; clearing removes the field), under the
  same rule as the other field edits, and a task created in PM Hub gets an entry
  that carries them. In a table document nothing is written and nothing is
  recorded as deferred.
- **Entries that are not work stay out of progress.** `VISION`, `PHASE`, `THEME`,
  `EPIC` (levels above the tasks), `DECISION`, `BLOCKER` and `DEPENDENCY`
  (coordination) are still cards on the board, but the project's progress is
  the progress of the rest: an undecided decision is not a task that is 0% done.
  A `PHASE` or an `EPIC` is not a card at all: it is a phase or an epic
  (see "Hierarchy of a YAML Roadmap").

### Hierarchy of a YAML Roadmap (Roadmap GAP-35d)

An entry's `parent` (else the nearest of its `feature`, `epic`, `theme` and `phase`
shortcuts, `ParsedRoadmapRow.parentRef`) places it. The older tables have no
hierarchy, and a project documented in them is untouched by all of this; the
latest skill's tables have one, in headings (last item below).

- **Phases and epics have an identity of their own.** A `type: PHASE` entry is a
  Phase and a `type: EPIC` entry an Epic, found by `externalId` (the entry's id),
  created when first seen, renamed when the title changes, and given the phase
  its parent chain names. A name would orphan and duplicate the record on every
  rename, so it is not the identity. Phases and epics made in the app have no
  `externalId` and are never touched by sync; one whose entry leaves the file is
  kept or removed as "Phases and epics that leave the Roadmap" says.
- **They are not tasks.** A task an earlier run made from such an entry is removed
  (soft, audited as a `DELETE` by `SYNC`, `structuralTasksRetired`), and its
  subtasks are set free. `THEME` and `VISION` have no record in PM Hub, so they stay
  as cards that count for nothing (`docs/domain-model.md` rollup rule 7), and a
  parent chain passes through them.
- **Where a task sits.** A parent that is an epic puts the task in that epic and in
  the epic's phase; a parent that is a phase, in the phase; a parent that is work
  (a task, a feature), makes it a subtask of that parent, which then sits where the
  parent sits. Sync sets `parentTaskId`, `epicId` and `phaseId` to match
  (`placementsChanged`) and audits a move as `ROADMAP_FIELD_UPDATE`.
- **The document owns it, without a conflict.** An entry that names a parent is
  placed there on every run; one that names none, or names one that is not in the
  file, is left as it is. No `CONCURRENT_FIELD_EDIT` is raised for the hierarchy:
  the values are internal ids a person could not judge, and a conflict resolved in
  favour of PM Hub could not always be written back. A placement made in PM Hub
  that the document could not take (see below) is therefore undone by the next
  run, and the audit shows both moves. A loop of parents is left alone.
- **Writing.** Moving a task in PM Hub writes its new place into the entry's
  `parent` (its parent task, else its epic, else its phase), under the same drift
  rule as the other field edits; moving it out of everything removes `parent`
  and the shortcuts, which would put it back. A task created in PM Hub gets an
  entry with its `parent`, and a `SUBTASK` type when that is a task. A place the
  document has no id for (an epic or phase made in the app) cannot be named, so
  nothing is written.
- **The latest skill's tables say it with headings** (Roadmap GAP-38, `docs/roadmap-parser.md`):
  a phase heading is a Phase, an epic heading an Epic, each identified by the id in
  the heading, and the rows of the tables under them are placed in that epic and
  phase, by the same rules; a Gaps row is placed in the phase its `Phase` column
  names. The tables have no column to write a move into, so a move made in PM Hub
  is not written, and it holds for a task in Active work or Near term (under no
  heading) but is undone at the next run for a task in a Plan table, whose
  heading says where it is.

### Unrecognized statuses, duplicate ids and blocked entries (Roadmap GAP-35b)

- **A status in none of the document's vocabularies** (a typo such as
  `IN_PROGES`, a private state such as `WIP`) is a mistake in the document, not
  a state to guess at. The task keeps the status it has, a task first seen
  with one is created `PENDIENTE`, and one `UNRECOGNIZED_STATUS` conflict
  (`localVersion {status}`, `externalVersion {statusRaw}`) asks a person to
  choose. It is checked on every row, not only a changed one, and raised once
  per distinct token per task — open or already answered — so an unrelated
  edit of the row does not ask again. Resolving: `MANUAL_EDIT` with a valid
  `status` (held to the permission of that move), `KEEP_LOCAL` or `DISMISSED`.
  `KEEP_EXTERNAL` is a 400: there is no document value to keep.
  The conflict closes by itself (`conflictsClosed`, recorded as an automatic
  `DISMISSED`) as soon as the row's status is one the sync knows — the document
  fixed the token, or the sync learned it — even when the row did not change,
  which the content-hash short-circuit would otherwise hide (Roadmap BUG-08).
- **Valid states with no Kanban column are not errors.** The per-entry
  vocabulary is `IDEA BACKLOG READY IN_PROGRESS REVIEW TESTING BLOCKED DONE
CANCELLED DEFERRED`, plus `PENDING` and `DECIDED` for a `DECISION` entry;
  `IDEA`, `REVIEW`, `CANCELLED`, `DEFERRED`, `PENDING` and `DECIDED` stay
  unmapped and raise nothing (a new task with one is `PENDIENTE`, which is a
  product question — where such tasks belong on the board — not a sync one).
  In the old tables every token outside the mapping table is unrecognized.
- **A duplicated id imports none of its copies.** Two entries or rows with the
  same id (in either format, across tables too) are ambiguous — which one is
  the task? — so each copy is an entry error (`duplicate id, also defined at
line N`), the task is protected like any unreadable entry, and a write-back
  to that id is refused. Keeping "the last one" silently was the defect.
- **A blocked entry keeps its title**, and a Blocked row reconciles the
  fields it carries — title and owner — instead of only the blocker. The
  columns a blocked row lacks (status, acceptance check) are undefined on it,
  so they stay as last known, as before. Recording the owner matters: the
  assignee comparison of "Owner and assignee" needs it to advance, or the same
  contested assignee would be raised again on every sync.

### Long titles (Roadmap GAP-39d)

A task read from the Roadmap whose title has more than 10 words (a word is a
whitespace-separated token with a letter or a digit in it) is normalized by the
instance's configured LLM into a title of at most 10 words and an extended
description; `docs/title-normalization.md` describes the feature. What sync does
and does not do about it:

- **Sync only marks it.** A task created from a row with a long title, or whose
  title the document changes to a long one, is stored with
  `titleNormalization = PENDING`. No network call is made inside the run, which
  holds the project's advisory lock for its whole transaction. After the run has
  committed (`sync.completed`), `TitleNormalizationService` works the project's
  queue in the background, one run per project at a time; the run's response and
  its result never depend on it, and the database is the queue, so a restart
  loses nothing.
- **The document is never written by normalization.** The title the document holds
  is kept in `Task.originalTitle` while `Task.title` shows the short one. Every
  comparison and every write that concerns the document uses
  `originalTitle ?? title`: step 5's title comparison and the closing of agreed
  field conflicts, a field edit's pre-edit baseline, and the Outcome cell (or
  `title:` field) a lifecycle write-back renders. So a row that changes for another
  reason does not put the long title back, and a status change made in PM Hub does
  not turn the document's long title into the short one.
- **A different title resets it.** When the document's title differs from
  `originalTitle ?? title` the document wins as before, subject to the per-field
  conflict check: `title` takes it, `originalTitle` and the state are cleared, a long
  one is queued again, and a description the normalization generated for the old
  title goes with it (`generatedDescription` records the text the system wrote; one
  a person wrote or edited stays). A person's own title edit, and a conflict
  settled with `MANUAL_EDIT`, stand as written and end the normalization;
  `KEEP_EXTERNAL` on a title is the document's side again.
- **The audit says SYSTEM.** `TITLE_NORMALIZE` events carry origin `SYSTEM`, never
  `UI` or `API`, because step 5's per-field check counts those as a person's edit.
- **Failure is local.** A failed normalization leaves the task with its title, state
  `FAILED` and a message free of the API key, and touches nothing else: the sync
  that queued it has long since succeeded.

## Agentslog ingestion

Entries matched on `## [ISO8601] | agent | TASK-ID | status-word` followed by
a `Summary` bullet and whichever of `Files`/`Verify`/`Follow-up`/`Pause`
follow it, in any subset — the old skill format always wrote all four except
`Pause`; the project-documentation skill v2 format has no `Follow-up` bullet
at all and only writes `Verify`/`Pause` when the entry's status calls for
them (`references/workflow.md`). Ingestion is
idempotent via the unique `rawEntryHash`, so re-parsing an overlapping
revision (e.g. across a rotation boundary) is safe. `taskExternalId` is
correlated to `Task.externalId` within the same project to backfill `taskId`.

Every run reads the ledger against what is stored and stores what is not, whether or not the file
changed (ADR-038, Roadmap BUG-37): a write-back records the new `lastKnownHash`, so a run that read
entries only from a changed file left PM Hub's own entry, and any an agent wrote since the run
before, unstored until the ledger changed again. A new entry found in an unchanged file belongs to
the ledger's newest revision.

Each entry also keeps what its status word means (`canonicalStatus`, `statusQualifier`) and
the optional `Handoff` and `Review` lines (`handoffTo`, `reviewResult`): see
`docs/roadmap-parser.md` (Roadmap TASK-06). The entries read before those columns existed are
classified by the sync that follows, a word at a time, so a second pass changes nothing.

### The stage the ledger gives a coarse row (Roadmap TASK-07)

A row of the latest skill says `TODO` or `IN_PROGRESS`, which is coarser than the board
(`IN_PROGRESS` covers development and QA, `TODO` covers pending and assigned). After the rows
are reconciled, each task whose row says one of the two takes the stage of **the latest entry
the ledger has for it** (the last one written in the hot ledger, else in the archive: file order,
never the agent's clock):

| Row says      | Latest entry                                      | Task becomes    |
| ------------- | ------------------------------------------------- | --------------- |
| `IN_PROGRESS` | `REVIEW` (also `TESTING`, `QA_REVIEW`), no `FAIL` | `QA`            |
| `IN_PROGRESS` | `REVIEW` with `Review: FAIL`, or `IN_PROGRESS`    | `EN_DESARROLLO` |
| `TODO`        | `ASSIGNED` (also `READY`)                         | `ASIGNADA`      |

Anything else is read as before: a row that says `DONE`, `PAUSE` or a Kanban word is the
document's, a word the skill does not know gives nothing, and a task that is `TERMINADA` never
moves. It reads and never writes: no document changes, no conflict is raised (QA and the row's
`IN_PROGRESS` are the same coarse state, so a later edit of the row is not a status
difference), and each change is audited as a `STATUS_CHANGE` with origin `SYNC` and counted in
`summary.stagesDerived`. It is the same in the table and the YAML format.

A change made in PM Hub stands over an older entry: the entry must have been **read** after
the task's last change of status (the time PM Hub ingested it, not the clock in its header),
unless that change was made by this very run from the document, which protects nothing. So a
person who sends a task back from QA is not overridden by the entry that put it there, and the
next entry is followed.

The same step keeps on each task **the stage its latest entry gives it** (`Task.ledgerStage`:
the stage of the word, `TERMINADA` for the exact closing word, null for a pause, a partial close or
a word it does not know; Roadmap TASK-14). It is derived data, written only when it changes and
without moving `updatedAt`, and it moves nothing: the card and the task page use it to say, in
words, "Registro: QA · PM Hub: EN DESARROLLO" when the two differ. A start in the ledger
(`IN_PROGRESS`) agrees with development and with QA alike; every other pair that differs is a
disagreement. The skill has accepted `REVIEW` and `ASSIGNED` since its 9302b58 (Roadmap
DEPENDENCY-01): on a board where no agent writes them, and no project turned on the QA handoff,
nothing changes.

## Write-back (Postgres → Documents)

Triggered by a task change made through the application or through the API (a person, or an agent with its
API key). The four that move a task through its
life — creation, starting (`EN_DESARROLLO`), completing (`TERMINADA`) and a
locked reassignment — follow the steps below in full. A field edit, a
dependency added or removed, a removal and a conflict resolution write the row
(or take it out) by the same rules, and only a removal writes a ledger entry
(see the sections after this one).

1. Persist the change in Postgres, inside a transaction.
2. If the task is new (no `externalId` yet), mint one: `PMH-<n>` via
   `Project.nextTaskSeq` (see `docs/domain-model.md`).
3. **Append the Agentslog entry first**, before touching the Roadmap row —
   this ordering (not the reverse) preserves the invariant step 6 above
   depends on ("a terminal log entry exists before a row can vanish") even if
   the process crashes mid-write-back. Only a curated subset of transitions
   auto-appends an entry: task created, status → `EN_DESARROLLO`, status →
   `TERMINADA`, and locked reassignment — and, in a project that turned on the
   QA handoff, status → `QA` (Roadmap TASK-08) — not every field edit, to
   avoid ledger-rotation churn from fine-grained UI activity. In a document of the
   older format the entries are `CREATED`, `IN_PROGRESS`, `DONE` and
   `REASSIGNED`; the latest skill's format has its own (see "Documents in the
   latest skill's format"). Apply the skill's own field sanitization (strip
   `|`/CR/LF) to every field.
4. Render the row into the correct table's exact column set — resolved by
   locating the row wherever it already sits in the document (Active, Near
   term or Blocked), not by reading `Task.roadmapTable` directly, so this
   self-corrects even against a document a bug once left in a
   `Task.roadmapTable`-inconsistent state (Roadmap GAP-19). Only the headers
   that table actually has are touched — Near term has no `Owner` column, and
   Blocked has neither `Outcome`/`Acceptance check`/`Status`/`Depends on`,
   just `Owner` (the same assignee field as every other table,
   `docs/roadmap-parser.md` "Owner cell parsing") plus its own
   `Blocker`/`Needed decision or event`, which write-back never touches. The
   `Depends on` cell is rendered from the task's actual current
   `TaskDependency` set — each entry by its resolved target's `externalId`,
   or its `rawExternalRef` when unresolved, sorted for a stable cell content
   regardless of add order (Roadmap GAP-22; see "Dependencies" below for the
   dedicated add-triggered write-back). The Kanban status is written
   **verbatim** — `Task.status`'s own enum spelling
   (`EN_DESARROLLO`, `QA`, ...) — `check_docs()` only validates heading
   presence, never cell values, so no round-trip mapping back to `TODO`/`DONE`
   is needed on write (ADR-002, `docs/Stack_Tecnologies.md`). If the assignee
   is `AI_AGENT`, emit `<displayName>@<ISO8601>` to match the skill's
   multi-agent Owner convention; humans are written bare.
5. Surgical single-row file edit: locate the row by ID within the correct
   table block, replace only that row's line(s) (or append if new); never
   regenerate other rows from DB state.
6. Before writing, re-hash the file against `Document.lastKnownHash`. If it
   drifted, the write does not reconcile the document first (the next sync
   does); it only checks the row being written: if the row's status no longer
   agrees with the task's (`rowStatusDiffers`), a
   `Conflict(kind=WRITE_BACK_COLLISION)` is raised (the task's status against
   the row's) instead of blind-writing, the Roadmap row is left as it is, and
   only the ledger entry of step 3 stands (audited
   `WRITE_BACK_AGENTSLOG_ONLY`). A drifted document whose row still agrees is
   written as usual: the edit replaces only that row's line, in the file as it
   is now, so the person's other edits stay.
7. Write, rehash, update `Document`, insert `DocumentRevision(source=UI)` (`source=API` when the call that
   caused the write was an API key's).
   Re-parse the written row and store its hash as the task's
   `lastSyncedContentHash` (and `lastSyncedAt = now`): the row on disk is
   exactly what PM Hub rendered, so the next read must neither mistake it for
   a document-side change nor treat the task's earlier, now-written UI edits
   as still contested.
8. `AuditEvent(origin=UI)`, operation `WRITE_BACK` with the trigger. The origin is the one of the call that
   caused the write (Roadmap GAP-44): `API` when an API key made it, with the agent as the actor, `UI`
   otherwise. Every kind of write-back follows it (creation, start, completion, locked reassignment, field
   edit, dependency, removal, conflict resolution), and so does the revision of step 7, so the trail of a
   document says that an agent wrote it. The sync keeps its own origins and `source=SYNC`.

### One unit, or nothing (Roadmap BUG-07a)

A task change and the write of its document are **one transaction** under the
project's advisory lock (`WriteBackService.inTransaction`): creating, editing,
assigning, moving, linking and removing a task each run their database change
and then the write-back inside it. Before, the change committed first and the
document was written in a second transaction, so a document that could not be
written returned a 500 with the change already saved, and retrying a creation
left a duplicate without an `externalId` that sync could not repair.

- Both happen or neither does. A document that cannot be read or written
  (`ENOENT`/`EACCES`/`EPERM`/`ENOTDIR`/`EISDIR`, or the target entry being
  unreadable) answers **422** `Not saved: …` — no server path in it — with
  nothing persisted, so a retry after fixing the folder creates exactly one task.
  Any other error keeps its own status.
- **The lock is taken before the change touches a row.** A write-back that held
  the lock and then waited for a row the change already held would deadlock;
  sync and every write-back take the lock first as well, so none can.
- The failure that remains is the reverse one: the document is written and the
  commit then fails. The document then holds a row PM Hub does not, which the
  next sync imports as a task — nothing is lost.
- Conflict resolution's write-back (BUG-06b) stays outside the resolution's
  transaction on purpose: a document that cannot be written must not undo a
  decision a person already made.

### Field edits

A UI edit that changes a Roadmap-backed field — `title` (Outcome) or
`acceptanceCriteria` (Acceptance check) — rewrites just those cells of the
task's existing row, in whichever table holds it: a Near term row is never
moved into Active work, and a Blocked row (which has neither column) is left
alone. No Agentslog entry is appended: an in-place edit never makes a row
vanish, so step 3's ordering has nothing to protect. In an entry of the YAML
format the same holds for `priority` and `progress` (see "Type, priority and
progress"); the tables have no such column, so for them dates, priority,
progress and hierarchy never touch the document. An ordinary assignment is a field edit of the same kind: it rewrites who the
entry names (see "Owner and assignee").

- Document unchanged since PM Hub last saw it: the cells are written.
- Document drifted: a cell that no longer holds the pre-edit value was edited
  on the document side too, so it is left untouched (`WRITE_BACK_DEFERRED`
  when nothing else is written) and the next sync raises it once as
  `CONCURRENT_FIELD_EDIT` (step 5).
- The written row becomes the task's `lastSyncedContentHash` only if the row
  carried no unreconciled document change; otherwise the next sync still
  applies or contests the document's changes to the row's other cells.
- **Moves that append no ledger entry** (an assignment, a move into
  `PENDIENTE` or `ASIGNADA`, the removal of the member who held an `ASIGNADA`
  task) are written into the Status cell the same way: the old tables get the
  Kanban word, the latest skill's tables keep or get `TODO`, an entry gets
  `BACKLOG` or `READY`. A row whose state the board has no column for (`PAUSE`,
  an `IDEA` entry) and a Blocked row keep theirs. Drift is compared in the
  document's vocabulary, whose `TODO` already covers both states. A member's
  removal is written after it commits, and a document that cannot be written
  does not undo it (Roadmap BUG-29).
- The window in which local edits count as unsynced (`lastSyncedAt`) closes only
  if the written row says the task's status. A move the row does not record, such
  as one to `QA` in a project without the ledger handoff, stays defended through
  later edits. A row with no status the board reads keeps the window open after
  an assignment.

### Dependencies

Adding a `TaskDependency` via `POST /projects/:id/tasks/:taskId/dependencies`
(Roadmap GAP-22) re-renders the task's whole current dependency set into its
row's `Depends on` cell, the same way every other lifecycle write-back does
(step 4 above) — not just the one dependency that was added, so the cell
always reflects the task's true current set even if it drifted for any
reason. No Agentslog entry, for the same reason as a field edit: an addition
never makes a row vanish. A task with no `externalId` yet, or whose row has
disappeared from the document, is left alone — its dependencies render on
its next real write-back.

**Removing one** (Roadmap IMPROVEMENT-01d2) is `DELETE
/projects/:id/tasks/:taskId/dependencies/:dependencyId`, with `task.write`: it
deletes the `TaskDependency` (a dependency belongs to its task, so an id from
another task is a 404), audits `DEPENDENCY_REMOVE` with what it was, and re-renders
the cell from what is left, in the same transaction — the same write as an
addition, which is why the removed one is simply no longer in the set. The cell
reads `—` once none is left. **The same one cannot be added twice**: a dependency on
the task already depended on, or on the same outside reference, is a 409, checked
under the project's lock so two requests cannot both pass.

Sync keeps a task's dependencies equal to its row's `Depends on` cell in
both directions (Roadmap GAP-35e). Each `TaskDependency` records whether the
document has listed it (`inDocument`): set when sync sees it in a row, and by
the add-dependency write-back above, which writes the whole set into the cell.
A dependency the document listed and no longer lists is **removed** (audited as
`DEPENDENCY_REMOVE`, origin ROADMAP), whether the document dropped it by hand or
PM Hub took it off and wrote the cell. Nothing else is ever removed:

- a dependency the document never listed (added in PM Hub while the row sat in
  a table with no `Depends on` column, so there was nowhere to write it);
- anything on a Blocked row, where an absent cell says nothing;
- anything on an unreadable or duplicated entry, which is present but not
  understood (see "Unreadable Roadmap entries").

**Cycles are checked in memory** (Roadmap IMPROVEMENT-01a). A run loads the project's
dependency edges once and checks every link against that graph, which each link
and removal it makes keeps current; adding `A -> B` is refused when `B` can
already reach `A`. The check used to be one query per hop, so a chain of 150
entries took 15 s and 500 outlasted the 20 s transaction; a chain of 500 now
syncs in a few seconds. A dependency added in PM Hub is checked the same way,
against the edges read once.

**A loop is reported, not swallowed** (Roadmap BUG-06c). A dependency the document
declares that would close a cycle is left unlinked — in both places sync can
skip one: a link that is refused when it is first read, and a reference that was
left dangling until its target appeared — and each is listed in
`summary.skippedCycles` as `{ from, to }`, the row that declares it and the
reference it names. The run is `PARTIAL` while any exists, and the project header
lists them; fixing the document clears the list on the next run. No notification:
it is a standing fact of the document, like an unreadable entry that has not
changed.

The flag starts false for dependencies that existed before it did; the next
sync that sees them listed sets it, so removal applies from then on. A
document that loses a `depends_on` by accident (a bad merge) does remove the
dependency here; the audit event records what went, and the dependency is
re-linked by the next sync once the document lists it again.

### Removal

Removing a task in PM Hub (a soft delete, `docs/domain-model.md`,
`removalCause = APP`) appends a `REMOVED` Agentslog entry first and then takes
the task's row out of whichever table holds it; a table left without rows gets
its `—` placeholder row back. Sync skips such a task entirely: a row that still
names it neither recreates nor updates it, and its missing row changes nothing. A
task the document removed, or one retired because its entry is a phase or an
epic, does come back: see "Removed rows, and rows that come back".

### Documents in the latest skill's format (Roadmap GAP-37b)

The project-documentation skill's current tables (`docs/roadmap-parser.md`)
are validated by the skill's own `check`, which rejects what write-back used to
produce. A document is in that format when one of its tables has a `Pause
reason` column; only then does write-back change, so every other document is
written exactly as before.

- **A row is found wherever it is.** Active work, Near term, every Plan table
  and the Gaps table are searched in order for the ID, so editing a Plan or
  Gaps row edits it in place instead of appending a duplicate to Active work.
  The title (`Outcome`) is written to the `Name` cell in a table that has one,
  shortened to its first 10 words (the skill's `check` refuses a longer or an
  empty Name), and a new row also gets the whole title as its `Description`; an
  existing row's `Description` is never touched (and, read back, it is no
  description: it repeats the title). Where a table has neither, the
  title goes to `Description`. A new task's first row still goes to Active work
  (Roadmap TASK-26).
- **Status is the skill's word.** Every Status cell of the file must be `TODO`,
  `IN_PROGRESS`, `PAUSE` or `DONE`, so `PENDIENTE`/`ASIGNADA` are written
  `TODO`, `EN_DESARROLLO`/`QA` `IN_PROGRESS`, `TERMINADA` `DONE`. The
  distinction the vocabulary cannot carry stays in PM Hub, and reading the
  coarse word back is not a change: a task in `QA` against a row that says
  `IN_PROGRESS` raises nothing and moves nothing (`rowStatusDiffers`). A
  verbatim board word in the document (`QA`) still counts as itself.
- **A paused row stays paused.** A lifecycle or status write leaves `PAUSE` and
  its `Pause reason` alone, as a `BLOCKED` entry is left alone in the YAML
  format; only completing the task writes `DONE` and clears the reason (the
  skill's `done` does the same).
- **The ledger holds only states the skill accepts** (`IN_PROGRESS`, `PAUSE`,
  `DONE`), a real `Verify` on `DONE`, one holder per task, and no ID that is in
  neither Roadmap.md nor Features.md. This applies to both formats of the skill: the table
  with a `Pause reason` column and the YAML entries under `## Plan` and `## Cross-cutting`
  that its own `init` writes (Roadmap TASK-04; until then a YAML project got the older
  `CREATED`/`REASSIGNED`/`REMOVED` entries, signed by whoever clicked).
  **Every name is the actor's ledger name** (Roadmap TASK-04): the string the agent passes
  to the skill, which the skill compares exactly to say who holds a task. It is the agent's
  chosen ledger name, else its display name; a person's is the display name. An alias is never
  written. What the owner cell and `assigned_agent` say is the display name, on purpose
  (Roadmap GAP-45, answered): the skill never reads them as an identity. Its `claim`,
  `pause`, `handoff`, `review` and `done` take the holder from the ledger's latest entry
  (`task_state`), and only _write_ the Owner cell (`<agent>@<timestamp>`, on `claim`, `assign`
  and `handoff`); its `check` compares ledger names, never an owner. PM Hub reads either
  string back to the same agent (Roadmap TASK-02), so the two spellings can differ without
  anything disagreeing. Writing the ledger name there too would change three comparisons
  (the drift checks of a field edit, a resolution and a reassignment, which match the
  document's owner against the previous assignee's display name) with no reader to serve.
  Revisit if the skill ever reads the cell as an identity.

  | Event                           | Entries                                                                                                |
  | ------------------------------- | ------------------------------------------------------------------------------------------------------ |
  | created                         | none — there is no such state, and the row carries it                                                  |
  | started (`EN_DESARROLLO`)       | `IN_PROGRESS` for the assignee (else the requester), `Verify: pending`; none if the task is held       |
  | completed (`TERMINADA`)         | `DONE`, `Verify: marked done in PM Hub by <name>; no automated check ran`                              |
  | held task given to someone else | `PAUSE` for the previous holder (`OTRO - reassigned in PM Hub to <name>`), then `IN_PROGRESS` for them |
  | removed                         | none — an entry for a row that is gone fails the skill's ID check; the audit trail records it          |

  Rejected: `CREATED`/`REASSIGNED`/`REMOVED` words (the check rejects them), and
  `DONE` for a removal (it would read as a completed capability). Known limit:
  removing a task that already has ledger entries leaves those entries naming an
  ID that is no longer in Roadmap.md, which the skill's `check` reports; PM Hub
  does not invent a Features.md entry to satisfy it.

Checked with the upstream skill's own script: a project made by its `init`,
its `claim`, and PM Hub's create, start, reassign, edit, complete and remove all
leave `check` passing (a `CREATED` entry, by contrast, fails it).

### The QA handoff in the ledger (Roadmap TASK-08, GAP-40)

A move to QA, by the board or by an agent through MCP, used to write nothing: the ledger, which
is the source of truth for ownership, did not know the handoff. A project can now ask for it
(`Project.ledgerQaHandoff`, off for every project, set in the project settings). The switch is the
project's word that its copy of the skill accepts `REVIEW` (the skill's 9302b58 does; an older
copy rejects it, which is why nothing is written until it is on). With it off the board writes
exactly what it did before, and a `REVIEW` entry an agent wrote reads as no state of its own.

With it on, in a Roadmap of the skill's tables (a `Pause reason` column) the three moves around
QA write the review stage as the skill's own `handoff` and `review` commands do, in the **same
transaction** as the move (a ledger that cannot be written rolls the move back, Roadmap BUG-07):

| Move                                  | Ledger shows                                | Entries                                                                                                             |
| ------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| → `QA`                                | held, or a returned review                  | `REVIEW` in the holder's name (`Handoff:` the reviewer asked for, if any; Verify says it was moved in PM Hub)       |
| → `QA`                                | nobody holds it                             | `IN_PROGRESS` then `REVIEW`, both in the assignee's name (the skill only hands over what is held)                   |
| → `QA`                                | a handoff already waiting                   | none                                                                                                                |
| `QA` → `TERMINADA`                    | a handoff waiting                           | `REVIEW` with `Review: PASS` in the approver's name, then `DONE` (the reviewer who passes a task may close it)      |
| `QA` → `EN_DESARROLLO`                | a handoff waiting, sent back by another     | `REVIEW` with `Review: FAIL - <note>` in the sender's name, then `IN_PROGRESS` in the holder's name with the reason |
| `QA` → `EN_DESARROLLO`                | a handoff waiting, taken back by the holder | `IN_PROGRESS` in the holder's name, "Handoff withdrawn"                                                             |
| `QA` → `EN_DESARROLLO` or `TERMINADA` | no handoff in the ledger                    | what the move wrote before the switch: `IN_PROGRESS` (none if held) or `DONE`                                       |

The **holder** is the agent of the task's latest `IN_PROGRESS` entry (a review is not the holder's),
so the `IN_PROGRESS` after a failed review is the holder's, as the skill's `check` requires of a
claim that follows a review. Names are the actors' ledger names, compared without regard to case.
The optional `note` of the transition request is the text of the handoff, of the rejection, or of the
approval (`Review: PASS - <note>`; 400 with any other move); it is kept in the audit of the move whether or not the ledger takes it. The older document
formats and the YAML entries have no review state: there the move writes the row's Status (`QA`, or
`TESTING` in the YAML format) and no ledger entry. The MCP tools `handoff_task` and `review_task` send it (Roadmap TASK-10), and so does the board
(Roadmap TASK-28): the task page has an optional note field beside the reviewer, sent with the move
to QA and with its answer; dragging a card from QA back to development asks why in a dialog
(cancelling leaves the card where it was); the review queue sends the reason it already asked for.

Decision (Roadmap TASK-08): an opt-in switch rather than detecting the skill's version, because a
document cannot say which skill wrote it, and a wrong guess would fill the ledger with entries
the project's own `check` rejects. Alternative rejected: writing `REVIEW` always (breaks SMARTHR,
the one real project, on the older skill).

### Onboarding an empty project (Roadmap GAP-36a)

Creating a project on a local docs folder that is empty, or not there, made its
first sync and its first task fail on a file that did not exist. `POST /projects`
now calls the provider's `ensureDocuments`, which creates the folder and only the
files that are missing among `Roadmap.md` and `Agentslog.md` (a file that exists
is never touched; a folder outside the allowed roots is still a 400 and nothing is
created) and the response lists them in `scaffolded`. The skeletons
(`projects/document-skeletons.ts`) follow the latest skill's tables, so the first
task is written into Active work with the skill's words and the skill's own
`init` and `check` accept them. The GitHub provider creates nothing: a file there
is a commit to someone's repository.

### Revision retention (Roadmap BUG-07c)

Every changed sync and every write-back stores a full copy of the document as a
`DocumentRevision`. `RevisionRetentionService` keeps the newest
`DOCUMENT_REVISION_RETENTION` of each document (default 200; `0` keeps all) and
deletes the rest, daily at 03:00 and outside the write-back lock. It counts
revisions rather than age, so a document that rarely changes never loses its
only history. Nothing holds a foreign key to a revision (the ledger's
`sourceDocumentRevisionId` is a plain string nothing reads back, and the
dashboard and the revision list ask only for the newest), so trimming breaks no
pointer; the one visible effect is a `404` for a deleted revision's id.

### Sync run retention (Roadmap TASK-50)

Every synchronization writes a `SyncRun`: about 230 a project a day with the scheduler on.
`SyncRunRetentionService` keeps the newest `SYNC_RUN_RETENTION` runs of **each project** (default 500; `0` keeps all)
and deletes the older ones, daily at 03:30 UTC and off the request path, **except the runs that failed**, which stay
however old: they are the ones worth reading later. The newest runs stay whatever they are, and the boundary is the start
time of the last one kept, so runs that share it are kept rather than cut in two. The count is per project, so a busy
one never costs a quiet one its history. Nothing holds a foreign key to a run (a notification carries its id as plain
JSON), so trimming breaks no pointer. One project's failure is logged and does not stop the others; a value that is not a
whole number stops the start and names the variable.

## Conflicts (brief §26)

`Conflict` is a first-class entity with its own endpoints/UI route, not just
a log line. Sync never _decides_ a conflict; an authorized user sees local
vs. external versions and chooses `KEEP_LOCAL`, `KEEP_EXTERNAL`, or
`MANUAL_EDIT` (or dismisses it). Resolving a conflict writes an `AuditEvent`
and, if the resolution changes stored data, may trigger a normal write-back.

### Kinds, and what each resolution does

| Kind                                      | Raised when                                                                                                                                       | `KEEP_LOCAL`                                                                                         | `KEEP_EXTERNAL`                                                                  | `MANUAL_EDIT`                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `CONCURRENT_FIELD_EDIT`                   | a field was edited in PM Hub (UI or API) and in the document since the last sync (step 5)                                                         | the task stays; the document gets the task's value                                                   | the task takes the document's value; nothing is written                          | the task and the document take the person's value      |
| `WRITE_BACK_COLLISION`                    | a write-back finds the row's status no longer agrees with the task's (step 6)                                                                     | as above                                                                                             | as above                                                                         | as above                                               |
| `ROADMAP_ROW_DISAPPEARED_NO_TERMINAL_LOG` | never now: only conflicts an earlier version left open, which the next sync closes as it removes the task (step 6)                                | the task stays, recorded as having no row; nothing written                                           | the task moves to `TERMINADA` and has no row (needs the permission of that move) | the person picks the status (and table) the task keeps |
| `QA_APPROVAL_REQUIRED`                    | the document closes a task that is in QA (its row says `DONE`, or it left the Roadmap with a `DONE` entry) in a project that requires QA approval | the task stays in QA; the document gets QA written back (a row that had left is recorded as missing) | the task moves to `TERMINADA`; needs `task.qa.approve`                           | the person picks a status                              |
| `UNRECOGNIZED_STATUS`                     | the document's status word is in neither vocabulary ("Unrecognized statuses…")                                                                    | the task keeps its status                                                                            | refused (400): there is no value to keep                                         | the person picks a status                              |

`DISMISSED` settles any of them without choosing a value; for a disappeared row it
records the missing row the same way `KEEP_LOCAL` does.

- **`RESTORE_ROW` is history** (Roadmap GAP-46, replaced by GAP-77): the strategy is
  refused (400), and a removed task's row is restored from the task itself
  ("Removed rows, and rows that come back").

- **`MANUAL_EDIT` names only what the conflict contests** (the keys of its two
  versions) and each value is validated like the same edit elsewhere: `title`
  not blank, `status` one of the board's, `assigneeActorId` an active member of the
  project, `priority` `CRITICAL`…`LOW` or null, `progressPercent` a whole number from 0
  to 100 or null, `acceptanceCriteria`/`rawOwner`/`description` text or null, `roadmapTable`
  `ACTIVE`/`NEAR_TERM`/`BLOCKED` or null. Anything else is a 400.
- **A resolution is no way around the rules of the change it applies.** The route
  needs `conflict.resolve`; applying a status needs what the same move would
  need as a transition (the strongest key a jump crosses), an assignee what an
  assignment needs, any other field `task.write` (Roadmap SECURITY-02). A status
  the resolution changes is audited as a `STATUS_CHANGE`, so the per-field check
  of the next sync sees that this side just touched it, unless the resolution
  took the document's side and could close that window (below).

### Resolving writes back (Roadmap BUG-06b)

A resolution that chose PM Hub's value writes it to the document — before, only
PostgreSQL changed, and the stored hash already said the two were in sync, so no
later sync repaired the document.

- `KEEP_LOCAL` writes the task's current value of each contested field;
  `MANUAL_EDIT` writes the person's. `KEEP_EXTERNAL` and `DISMISSED` write
  nothing, and neither does a field that already holds the same value.
- Fields with a place in the document: `title` (Outcome), `acceptanceCriteria`
  (Acceptance check), `status` (the Status cell verbatim, or the entry's
  mapped `status`; a BLOCKED entry keeps its own), `assigneeActorId` (the
  owner, as in "Owner and assignee") and, in an entry of the YAML format,
  `priority` and `progressPercent` (as in "Type, priority and progress").
  `rawOwner` is only the owner's raw text and is not written, nor is `description`
  (the cell is only read).
- **`KEEP_EXTERNAL` closes the window of unsynced edits** (`lastSyncedAt = now`)
  when the row is still the one sync read, agrees with the task on its status and
  on every other field it carries, and no other conflict of the task is open.
  Otherwise the window stays, and the document's next move is contested again
  (Roadmap BUG-29).
- **Only over what the conflict showed.** A field is written only if the document
  still holds the value the conflict recorded as its side. If the document moved
  on since, that is an edit the person has not seen: it is left
  (`WRITE_BACK_DEFERRED`) and the next sync raises it as a conflict of its own.
- Runs after the resolution has committed, under the project's advisory lock, and
  audited as `WRITE_BACK` with trigger `CONFLICT_RESOLUTION`. A document that
  cannot be written (folder gone) is logged; it does not fail or undo a
  resolution that already happened. The task's baseline (`lastSyncedContentHash`,
  `rawOwner`, `lastSyncedAt`) moves to the written row only if the row carried no
  other document change.
- A `ROADMAP_ROW_DISAPPEARED_NO_TERMINAL_LOG` conflict writes nothing: keeping
  the task does not re-add its row.

### Keeping the list honest (Roadmap BUG-06a)

Conflicts used to pile up (a missing row raised a new one on every run — 7 on
one task — and stayed open after the cause was gone). Now:

- **A removed row raises nothing.** Its task is removed (step 6) and its open
  conflicts close themselves; a disappeared-row conflict an earlier version left
  open closes too when the row comes back or a terminal entry confirms the task
  is done.
- **One open conflict per task and field.** A later document change to a
  field that is already contested updates the open conflict to the latest local
  and document values instead of adding another; only fields no open conflict
  covers get a new one, which is also the only case that counts as "raised" (and
  notified). When every contested field holds the same value on both sides
  again, the conflict closes itself.
- **Automatic closing is not a decision.** It is recorded as `DISMISSED` with no
  resolving actor and a `CONFLICT_RESOLVED` audit event marked `automatic`, with
  the reason; the run counts it in `summary.conflictsClosed`. No value is chosen
  or written anywhere.
- **A task a person kept without its row stays kept.** Keeping or dismissing a
  disappeared-row conflict an earlier version raised records that the task has no
  row (`roadmapTable` null, no task permission needed — it is not an edit of the
  task's content), and the sweep removes only a task that had a table. Seeing its
  row again gives it its table back — whether or not the row's content changed,
  which the row-hash check would otherwise decide — so losing the row later
  removes it.
- **An empty `Roadmap.md` is refused, not read as mass deletion.** A drained
  Roadmap keeps its structure (headings, table skeletons); a file that is empty
  or only whitespace, in a project that has tasks from the document, fails the
  run as a fixable document problem (422) inside the transaction, so nothing of
  the run is kept. An empty file in a project with no such tasks yet is fine.
