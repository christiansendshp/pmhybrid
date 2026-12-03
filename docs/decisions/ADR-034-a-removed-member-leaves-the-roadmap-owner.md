# ADR-034 — A removed member leaves the Roadmap owner

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/synchronization.md, docs/permissions.md (Roadmap GAP-63)

## Decision

Removing a member takes their name out of the Roadmap owner of every open task they held, under any name they answer to (display name, ledger name or alias): the Owner cell of the tables, or the assigned_agent or owner field of an entry that names them. Only their name goes: a row that already gives the task to somebody else is left, and so are executor and anybody else the entry names, so an accountable owner it keeps is read as the assignee at the next sync. Finished tasks keep their owner and the Agentslog is not rewritten

## Reason

The Roadmap is what agents read, and a row naming somebody who left keeps the task looking taken and hands it back to them if they are added again (Roadmap GAP-63). Emptying every owner field would erase what the document says about other people, and writing a ledger entry would speak for an agent that wrote none

---

This record is the row `ADR-034` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
