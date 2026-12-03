# ADR-031 — Moves without a ledger entry reach the row

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/synchronization.md, apps/api/test/pickup-after-assignment.e2e-spec.ts (Roadmap BUG-29)

## Decision

A move that appends no ledger entry (an assignment, a move into PENDIENTE or ASIGNADA, the removal of the member who held an ASIGNADA task) is written into the Status cell of the task's row in the document's own vocabulary; the window of unsynced local edits closes only when the row says the task's status, and a conflict settled with KEEP_EXTERNAL closes it too when the row is unchanged, agrees with the task on every field and the task has no other open conflict. A move to QA stays unwritten unless the project asked for the ledger handoff (BR-014)

## Reason

Assigning in PM Hub wrote the owner but not ASIGNADA, so an agent picking the task up in the document met an unwritten change and raised a conflict, settling it for the document raised another on the next move, and the audit read the agent's moves as the resolver's (Roadmap BUG-29). Letting sync ignore such changes would stop defending moves the document never saw, and leaving it as documented made the normal pickup of a task a manual step. The three e2e setups that expected a conflict now edit the document before PM Hub assigns, which is real concurrency; reordered, they passed on the code before the change

---

This record is the row `ADR-031` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
