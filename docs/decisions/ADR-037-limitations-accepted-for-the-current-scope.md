# ADR-037 — Four documented limitations are accepted for the current scope

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/features/known-limitations.md (Roadmap GAP-70)

## Decision

These limitations are accepted for the current scope and are not open work. A task's comments are listed and added, never edited or removed, and one written by someone else shows when the page is opened again. Workload's filter lists the projects with the same request My Projects makes, summaries included. ProjectContext exists only under ProjectDashboard's routes. The seed's role permissions only add, so a reseed leaves the union of what was there and what it seeds

## Reason

GAP-31 asked for listing and adding comments only. The request Workload makes is one My Projects already pays for and it has not been reported as slow. The context is scoped on purpose and fails loudly outside its routes. The seed is a development tool that refuses to run in production (docs/deployment.md). Each can become its own Roadmap row when someone needs it, without undoing this

---

This record is the row `ADR-037` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
