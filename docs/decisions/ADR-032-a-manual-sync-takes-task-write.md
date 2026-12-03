# ADR-032 — A manual synchronization takes task.write

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/permissions.md, docs/api-reference.md (Roadmap BUG-26)

## Decision

A manual synchronization (POST /projects/:id/sync, the header button Sincronizar ahora) needs task.write, and the button is shown only to those who hold it. Scheduled and webhook synchronizations are the system's and are not affected, and the history of runs and the last run stay readable by every member

## Reason

A synchronization creates and changes tasks and raises conflicts, so a reader should not be able to start one (assumption A-05 of the QA map, Roadmap BUG-26). task.write is what every default role but VIEWER holds and what the other import that changes a project's numbers asks (TASK-34). A new sync.run key would need granting in every installation and gains nothing today, and leaving the route to any member lets a reader change the project. A custom role without task.write loses the button until it is granted the key

---

This record is the row `ADR-032` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
