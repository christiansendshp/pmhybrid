# ADR-042 — A phase or an epic that leaves the Roadmap unfinished is removed, reversibly

- **Status:** CONFIRMED
- **Date:** 2026-12-09
- **Detailed in:** docs/synchronization.md, Phases and epics that leave the Roadmap; BR-003 in docs/ProductDescription.md; the GAP-78 row

## Decision

A phase or an epic made from a Roadmap entry (it has an `externalId`) whose entry or heading is gone is judged once, the run that first finds it gone. It is kept when the ledger has a DONE entry for its id, or when at least one task counting towards progress hangs from it and all of them are TERMINADA; otherwise it is removed: a soft delete (`deletedAt`) that leaves every view and is listed only on request (`?removed=true`, and in the Progress page), with what hung from it let go and named in its DELETE audit event. It is brought back when its entry returns, when a DONE entry for it arrives, or when the work it held has all been finished since. A phase or an epic made in the app, one whose entry cannot be read, and every one when the document states nothing at all are never removed. A removal raises no conflict; the run tells the members once, by a count, tasks and phases or epics together (`ROADMAP_ROWS_REMOVED`, Roadmap GAP-80)

## Reason

The owner's request of 2026-12-04 covers every line of the Roadmap, "task, gap, error or whatever it is": changed or gone, it must be reflected, marked ELIMINADA and off the panels except where removed ones are listed. ADR-041 did it for tasks; phases and epics were still kept for ever. What the owner did not say, and was adopted here, is when a phase or an epic that left has simply been finished: the skill takes a finished entry out of the file, so removing every vanished one would erase the finished plan, and keeping every one would ignore the request. The ledger and the state of its tasks are the same evidence ADR-041 uses. That rule is the agent's, adopted under the standing objective (a missing definition takes the most coherent one) and reversible; the removal itself is the owner's request. Finished work is never left among the removed: the skill takes the last row out before it writes the DONE entry, and an approval in QA can come late, so a phase or an epic judged unfinished in that window comes back once the work it held is all TERMINADA.

## Alternatives

- **Remove every one that left** (simplest): erases finished phases and their history from the progress view. Dropped.
- **Keep every one that left** (the state before): leaves dead phases on the panels, against the request. Dropped.
- **Judge on every run**: a kept phase would be removed as soon as work was opened under it after the entry left, and one removed could flip back and forth. Dropped for judging once, when it is first found gone.
- **Wait for a second run before judging**: would not cover a task waiting in QA, and would still remove and restore on a document that was truncated for longer than a run. Dropped for restoring finished work.
- **A status value ELIMINADA**: fails the skill check, as in ADR-041. Dropped.

## Impact

- New columns `Phase|Epic.entryLeftAt` and `deletedAt` (migrations `20261204210000_add_phase_epic_removal`, `20261204213000_add_phase_epic_entry_left`), applied with `prisma migrate deploy`.
- Every read of phases and epics (lists, progress, pace, risks, waiting, templates, task writes) leaves out the removed ones; `GET /projects/:id/phases` and `/epics` take `?removed=true`.
- A read-only look at the live instance on 2026-12-04 found that deploying this would remove the PMHYBRID phase F01 and the epics EPIC-01, EPIC-02 and F01-E01 on the first sync, since their entries are not in the document; LEGUS and SMARTHR lose nothing. It is reversible (their entries, a DONE entry or finishing their work bring them back) and no deploy was made: it needs the owner's new yes. No migration backfills `entryLeftAt`, so a record already gone from the document is judged by the first run after the deploy; read what that run would do on a copy first.
- The audit page still names a removed phase or epic in the events that took it down.

---

This record is the row `ADR-042` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
