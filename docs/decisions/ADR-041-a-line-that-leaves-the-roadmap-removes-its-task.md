# ADR-041 — A line that leaves the Roadmap removes its task, reversibly

- **Status:** CONFIRMED
- **Date:** 2026-12-04
- **Detailed in:** docs/synchronization.md, Removed rows, and rows that come back; BR-003 and BR-010 in docs/ProductDescription.md; the GAP-77 row

## Decision

A Roadmap line that leaves with no DONE entry removes its task: a soft delete shown as ELIMINADA in the list view and its CSV, and on no panel (BR-003). The cause of a removal is kept (APP, ROADMAP, STRUCTURAL). What the document removed comes back with its row, with a later DONE entry (which completes it, or asks a QA approver) or with Restaurar la fila (task.write), keeping its dependencies, comments and subtasks, and its assignee unless that actor is no longer a member. What a person removed in PM Hub never comes back (BR-010). A task that never had a row, a finished task, an unreadable entry and an empty document remove nothing. ELIMINADA is no value of Task.status. A removal raises no conflict; the run tells the members once, by a count (`ROADMAP_ROWS_REMOVED`, Roadmap GAP-80). This replaces the vanished-row part of ADR-025

## Reason

The owner asked on 2026-12-04 that a Roadmap line that changes or leaves be reflected in the system, marked ELIMINADA and off the panels except where removed ones are listed. A new status value would be written into Status cells (BR-002) and fail the skill check, so ELIMINADA is how a soft delete is shown. The removal is reversible because the skill takes a finished row out before it writes the DONE entry, and because a bad merge can drop rows. Nothing is left to decide about a removed task, so its open conflicts close themselves. Notifications were not asked for (GAP-80)

---

This record is the row `ADR-041` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
