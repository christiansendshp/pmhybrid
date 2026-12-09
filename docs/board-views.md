# The board and its views

What the project's board shows is held in its address, so a board can be reloaded, shared, or come back
to from a task, and it is the same board each time (Roadmap UX-02b). This page says what the address
holds and how each filter works. It grows with the views next to the Kanban (`FEATURE-13`).

## The views (Roadmap TASK-17)

A switcher at the top of the page, a navigation landmark called "Vistas del tablero", offers the views
that exist and only those: **Tablero** (`/projects/:id/kanban`, the board, whose address does not
change), **Lista** (`/projects/:id/list`), **En revisión** (`/projects/:id/review`), **Por agente**
(`/projects/:id/agents`), **Esperando** (`/projects/:id/waiting`), **Dependencias** (`/projects/:id/dependencies`) and
**Línea de tiempo** (`/projects/:id/timeline`), each described below. Every link carries the filters of the view being
left in its address, so the next view shows the same tasks; what only one view has (the board's grouping
and column order, the list's order and page) is not carried. A view that cannot use a filter that is on
says so in words under the switcher (today the queue of reviews, with the status). The current view is marked as the current page,
by weight and underline as well as by colour. A view is added to the switcher when it ships.

Both views are one page: the same toolbar, the same filters, the same address and the same remembered
state, so what is filtered on one is filtered on the other.

## The address

`/projects/:projectId/kanban` is the board. Only what differs from a plain board is in its query, so an
untouched board has a clean address. A value the board does not know is ignored, never an error: a
hand-edited or an old link still opens.

| Parameter   | Meaning                                                             | Values                                                                               |
| ----------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `q`         | Search by title or Roadmap ID                                       | any text                                                                             |
| `status`    | Only the tasks in this column of the board, or the removed ones     | `PENDIENTE`, `ASIGNADA`, `EN_DESARROLLO`, `QA`, `TERMINADA`, `ELIMINADA` (list only) |
| `assignee`  | Assignee                                                            | an actor id, or `__unassigned__`                                                     |
| `priority`  | Priority                                                            | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`                                                  |
| `phase`     | Phase                                                               | a phase id                                                                           |
| `epic`      | Epic                                                                | an epic id                                                                           |
| `blocked`   | Only the blocked                                                    | `1`                                                                                  |
| `stale`     | Only the unfinished tasks that have not moved for more than N hours | a whole number from 1 to 8760 (the toolbar offers 24, 72, 168, 720)                  |
| `kind`      | Only the tasks whose assignee is a person or an agent               | `HUMAN`, `AI_AGENT`                                                                  |
| `reviewer`  | Only the tasks this actor was asked to review                       | an actor id                                                                          |
| `divergent` | Only the tasks whose ledger and board disagree about the stage      | `1`                                                                                  |
| `instant`   | Only the tasks closed within minutes of starting                    | `1`                                                                                  |
| `group`     | Swimlanes                                                           | `assignee`, `phase`, `epic`, `priority`                                              |
| `sort`      | Order inside every column                                           | `priority`, `dueDate`, `progress`, `updated`, `externalId`                           |

The board also remembers, for the length of the session, what each project's board was left with: a
link back to the board that carries no query (a breadcrumb, the tab) finds the filters where they were
left. An address that names a view wins over what was left.

## The list (Roadmap TASK-18)

`/projects/:projectId/list` shows the tasks as a table: ID, title (shortened like a card's, with the whole
title as its tooltip), state (with the "Registro: … · PM Hub: …", "Cierre inmediato" and "Sin fila en el Roadmap" notes), agent
(with its kind and model), reviewer, priority, time in the stage, due date and last update. It does not
load every task: it asks the server for one page of 50 (`GET /projects/:id/task-table`), filtered with the
same filters as the board and ordered by the column the person chose over everything the filters keep,
so the order is the same on every page and a project of any size shows its first page at once.

Its address holds, besides the filters above, `order` (the column: `externalId`, `title`, `status`,
`assignee`, `reviewer`, `priority`, `age`, `dueDate`, `updatedAt`; creation order when absent), `dir`
(`desc`; ascending when absent) and `page` (from 2; the first when absent). A value that makes no sense
is ignored. Changing a filter, or the order, goes back to the first page; a page past the end goes to the
last one there is. Each header is a button that orders by its column (again, the other way round) and
says so with `aria-sort`; "ascending" on the time in the stage is the shortest first. Text is ordered the
way a person reads it ("PMH-2" before "PMH-10"), the status by the board and the priority from the most
urgent, and a task with no value for the column goes last either way. The table scrolls inside its own
region, which has a name and can be reached with the keyboard, so the page does not scroll sideways on a phone.

## The filters of Roadmap TASK-16

All of them narrow the cards already loaded, and they combine with each other and with the older
filters.

- **Without movement** (`stale`): the task has been in its stage for longer than the hours asked, by
  `statusChangedAt` (Roadmap TASK-11). A finished task is never stale: it waits for nothing. A task
  that moved exactly that long ago is not yet stale.
- **Kind of assignee** (`kind`): a person or an agent; a task nobody holds is in neither.
- **Reviewer** (`reviewer`): the tasks that actor was asked to review while they are in QA
  (Roadmap SUBTASK-09.1).
- **Ledger and board disagree** (`divergent`): the stage the ledger's latest entry gives the task
  differs from its status (Roadmap TASK-14). A start in the ledger (`IN_PROGRESS`) agrees with
  development and with QA alike, as the sync reads a coarse row; every other pair that differs is a
  disagreement. A task whose ledger says nothing about its stage never disagrees.
- **Instant closes** (`instant`): the task was closed within the project's threshold of its first
  start in the ledger (Roadmap TASK-12).

## Filter by status and export to CSV (Roadmap TASK-53)

**Estado** (`status`) keeps the tasks of one column of the board and combines with every other filter.
The board still draws its five columns, so a card can be dragged to another one; a card moved out of the
status asked leaves the view, as with any filter. The queue of reviews is always the tasks in QA: it does
not offer the filter, and says "Esta vista no usa: estado." when one is carried to it. **Limpiar filtros**
stays there on purpose: it is how a person drops the carried status from that view, although the queue
looks the same, so the next view is not narrowed by it.

## Removed tasks (Roadmap GAP-77)

A removed task is on no panel. The **list** alone can ask for them: **Estado** offers `ELIMINADA` there
and nowhere else, and the other views say "Esta vista no usa: estado." when it is carried to them, as the
queue of reviews does with any status. Each removed row says what removed it ("Salió del Roadmap" or
"Quitada en la app"), when, and the status it had; its title is not a link, because a removed task has no
page. A task the Roadmap removed offers **Restaurar la fila** to whoever may write tasks
(`docs/synchronization.md`, "Removed rows, and rows that come back"). The export writes `ELIMINADA` as
the status of such a row and leaves its progress empty.

## Removed phases and epics (Roadmap GAP-78)

A phase or an epic whose Roadmap entry left before its work was done is on no view: the progress tree,
the pace, the risks and the waiting list leave it out, and no task or template can be pointed at it. The
Progress page lists them apart, under "Fases y épicas eliminadas del Roadmap" (closed until opened), each
with the date it left; the audit page still names them in the events that took them down. Nothing there
is restored by hand: it comes back when its entry returns or the ledger closes it
(`docs/synchronization.md`, "Phases and epics that leave the Roadmap").

**Exportar CSV**, on the board and on the list, downloads the tasks the filters keep and nothing else,
as `tareas-<project>-<day>.csv`. It only reads, so any member who sees the project may use it.

- From the **board**: every card the filters keep, column by column from left to right and in the order
  each column shows, the cards folded away past the cap of a column included. A board grouped in lanes is
  written lane by lane from the top, as it is drawn, and column by column inside each (Roadmap BUG-34).
- From the **list**: every page, not only the one on screen, in the order of the list (read in pages of
  500 from `GET /projects/:id/task-table`).

The file has one row per task and these columns: ID, Título, Estado, Prioridad, Responsable, Tipo de
responsable, Modelo, Revisor, Fase, Épica, Avance (%), Bloqueada, Motivo del bloqueo, Vence, Fecha
estimada, En la etapa desde, Actualizada. It is made for a spreadsheet set to Spanish: `;` between
columns, CRLF between rows and a UTF-8 byte order mark. Days are written `YYYY-MM-DD`, moments
`YYYY-MM-DD HH:mm` in the browser's time zone. A cell that starts as a formula would (`=`, `+`, `-`, `@`,
a tab or a line break) is written with an apostrophe in front, so a title can never run in the
spreadsheet that opens it.

The file is not a snapshot of one instant: tasks that change while a long list is being read can move
between pages. A task is never written twice, but one that moved back a page can be missing; exporting
again reads it.

## What is waiting (the list, Roadmap TASK-32)

`GET /projects/:projectId/waiting` gathers in one list, **the longest waiting first**, what a project waits for.
Three kinds, each with the time it began:

| Kind       | What it is                                                                                                                                                                                                         | Since when                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `BLOCKED`  | A task in the Roadmap's Blocked table: its reason, the decision it needs, how many unfinished tasks depend on it, and whom the ledger says it waits for, when its latest entry says it (`BLOQUEADO_PO` gives `PO`) | `blockedSince` (Roadmap TASK-31)                                                 |
| `DECISION` | A task whose **latest** ledger entry is a block and that is not in the Blocked table: the row still says it works                                                                                                  | The entry's own time (the agent's clock: shown, never trusted for anything else) |
| `CONFLICT` | An open conflict, with the task it is about when it is about one                                                                                                                                                   | When it was detected                                                             |

A task that is finished is in none of them, a ledger block followed by any other entry is not a block any more,
and a resolved conflict is not open. The latest entry of a task is the last one in the file (Roadmap TASK-07),
not the one with the latest clock. A blocked task that the ledger also says waits on someone is one item, not
two. The response also counts the blocked tasks per phase and per epic (the ones in none are a group of their
own, last among equals), and says `ledgerUnreadable` when the ledger could not be read, so the missing
decisions are not taken for none. It is read-only, and any member may read it: it is what the Blocked table, the
ledger and the conflicts page already show them.
`/projects/:projectId/waiting` ("Esperando", Roadmap TASK-21) shows that list as a view next to the others and adds
no query of its own. Each wait says its kind in words (Bloqueada, Espera una decisión, Conflicto abierto), the task
(a link to its page) or, for a conflict about the document as a whole, a link to the conflicts, and how long it has
waited ("hace 3 d", the date in its title); a blocked task says its reason, what it needs, whom it waits for and how
many tasks it holds back, and the blocked count per phase and per epic is listed below. It keeps the filters of the
board: the waits of tasks they leave out are not listed, and what is about no task always is. When the list cannot be
read it says so (an alert) instead of an empty page, and when the ledger could not be read it says the list is not
complete.

## What blocks what (Roadmap TASK-22)

`/projects/:projectId/dependencies` ("Dependencias") shows **the critical path and what waits for what**, and works out
nothing of its own: it reads `GET /projects/:projectId/risks` (`docs/risks.md`) once per visit.

- **Camino crítico**: the longest chain of open tasks by dependency, in the order the work has to be done, as a
  sentence and an ordered list, each task a link to its page with its status. It is **the project's**, so the filters
  of the board do not narrow it, and the page says so ("De todo el proyecto: no usa los filtros del tablero").
- **Qué espera a qué**: every open task that depends on other open tasks, **the one that waits for the most first**,
  with what it waits for (each a link with its status, "· bloqueada" when it sits in the Blocked table). A dependency
  on a finished task is no wait, so it is not listed. This list **does** keep the filters of the board: a task they
  leave out is not listed. With none it says so ("Ninguna tarea abierta espera a otra").

When the risks cannot be read it says so (an alert) instead of an empty page. The page is hosted by the same
component as the other views (`data.view`), with their toolbar and filters.

## The review queue (Roadmap TASK-19)

`/projects/:projectId/review` shows only the tasks in QA, as a queue per reviewer (Roadmap SUBTASK-09.1):
the queue of whoever looks at it first and named "Tu cola", then the tasks nobody was asked to review ("Sin
revisor"), then the other reviewers by name; in each one the task that has been in QA longest comes first.
Each task shows who developed it, how long it has waited in QA and the start of the last thing the ledger said
about it. **Aprobar** and **Rechazar** are the transitions the board already has (QA to TERMINADA, QA back to
EN_DESARROLLO) with the permissions they already need, `task.qa.approve` and `task.qa.reject`: a person who does
not hold one does not see its button, and the API refuses regardless. Rejecting asks for the reason (it is
required), keeps it as a comment on the task ("Rechazada en revisión: …") before the task goes back, and does
not send the task back if the comment could not be kept; the reason also travels as the note of the
move, which a project that records the QA handoff writes into its ledger (Roadmap TASK-28). When nothing
waits it says so in words. It uses the
same filters and address as the other views.

## The view by agent (Roadmap TASK-20)

`/projects/:projectId/agents` has a lane for every agent that is an active member of the project, **the idle
ones too**, with its tasks by stage (the one that has waited longest first in each), how many it has and, when
the project sets a limit per agent, its work in development against it ("en desarrollo 2/1 ! excedido"; read
against every task of the project, not what the filters leave). The tasks no agent holds, because a person
does or nobody does, are in no lane and are counted in words above them. Below the lanes, a lane marked as
"Sin registrar" lists the names the ledger carries that no registered agent answers to (`GET
/projects/:id/unresolved-names`, Roadmap TASK-02), with how many entries carry each and why: no agent
answers to it, or two do, and how many tasks they are about and since when (Roadmap TASK-03). Whoever may manage
the project's members and create agents also gets **Registrar como agente** on a name no agent answers to: it
creates the agent with that name and adds it to the project (`docs/permissions.md`), and the lanes, the list
and the board are read again. If that list cannot be read, the view says so and keeps the lanes. It reads what
the board and the workload read, and nothing more than that one list.

## The timeline (Roadmap TASK-23)

`/projects/:projectId/timeline` shows the tasks by phase, each as the stretch of time it was worked on, on one
axis from the earliest start to now (marks every day, week or month, whichever keeps them to about eight).
Phases are in their order, the tasks of no phase are a last group ("Sin fase"), and a phase none of the tasks
the filters keep belongs to is left out. A phase's header says how many tasks it has, the days it covers and how
many were never started ("sin iniciar"), and a thin bar shows that span. A phase opens and closes with its
button; when more than 80 tasks are drawn only the phases with something open start open, and **Abrir todas** /
**Cerrar todas** do the rest. It uses the same filters and address as the other views.

A task is drawn when it was started, and a bar is:

|                   | Starts                                                                                                                                  | Ends                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| In the ledger     | the first `IN_PROGRESS` entry (the agent's own clock)                                                                                   | the last `DONE` entry, if the task is done; otherwise it is **open** and fades out to now |
| Not in the ledger | its creation, but only once it is in development, in QA or done (one still waiting has nothing to draw and is counted as "sin iniciar") | its completion time, if done; otherwise open                                              |

A close dated before the start (a clock that was wrong) says nothing: the completion time of the task, or the
time it last changed, ends the bar instead, and a done task with no usable date is a mark at its start. A task
the ledger closed but the board does not show as done (it was reopened) is open: the board decides whether it
is done. A task **closed instantly** (Roadmap TASK-12: under the project's threshold after its first
`IN_PROGRESS`) is a **mark** at its close, not a bar of no width, and so is any close under a minute. Bars from
the ledger are solid, bars whose dates come from the task itself (no ledger entry) are striped; the legend says
so, and so does every row in words: its dates, how long it lasted and where they come from. The drawing is
hidden from assistive technology; the words are the content. The ledger's dates come from `GET
/projects/:id/metrics/spans`; if that cannot be read the view says so and draws from the tasks' own dates, with
no instant closes marked. Nothing here is a plan: the documents carry no planned dates, so none is drawn.

## Advisory limits on the work in progress (Roadmap TASK-15)

A project may set three limits in its settings (`project.update`): tasks in development, tasks in QA and
tasks in development **per agent**, each a whole number from 1 to 999, or empty for none (every project
starts with none). They warn and never block: a move into a full column goes through.

On the board without swimlanes a column with a limit reads "EN DESARROLLO 4/3 ! excedido" when it is
past the limit, and "EN DESARROLLO 3/3" when it is full without being past it; the counter is the whole
project's count in that status, not what the filters leave. Grouped by assignee, the lane of an agent
reads "en desarrollo 4/3 ! excedido" against the per-agent limit (the tasks of that agent in
development; people have no limit). The excess is a word and a mark, never colour alone. After a move
that leaves a column past its limit the board says so in a status line ("El límite avisa, no impide
mover tareas"). A project with no limit shows none of this.

## The card

Besides what the board always showed, a card says in words (never by colour alone): the agent with its
kind and model, how long the task has been in its stage ("en QA hace 2 d", from `statusChangedAt`, in
elapsed time so a day boundary or a time zone changes nothing; none for a finished task), the reviewer
while it is in QA, an instant close, a disagreement between ledger and board ("Registro: QA · PM Hub:
EN DESARROLLO"), and, when
the card is hovered or has focus, the start of the latest ledger line
(120 characters), which the title link also carries as its description for a screen reader.
