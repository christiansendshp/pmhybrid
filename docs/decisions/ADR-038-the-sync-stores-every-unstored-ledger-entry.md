# ADR-038 — Every synchronization stores the ledger entries it has not stored

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/synchronization.md, Agentslog ingestion (Roadmap BUG-37)

## Decision

Every synchronization stores the Agentslog entries, hot and archived, that the project has not stored yet, told apart by their hash, whether or not the file changed since the run before. The stored entries are the only record of what was read: the document's hash decides when a revision is recorded, not whether the ledger is read

## Reason

A write of PM Hub's own records the ledger's new hash as seen, so reading entries only from a changed file left its entry, and any written since the run before, out of the database until the ledger changed again. Having the write-back store them would repeat the relink after commit and recover nothing already missed, and not recording its hash would add a revision per write and recover nothing either. The cost is one query of the project's stored hashes per run. The first run after upgrading stores what had been missed, which counts as newly read in the task's activity and on the dashboard

---

This record is the row `ADR-038` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
