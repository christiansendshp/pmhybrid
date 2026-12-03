# ADR-029 — My Projects shows the first fifty projects

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/testing.md, docs/Roadmap.md (GAP-58), apps/web/src/app/features/my-projects/my-projects.ts

## Decision

My Projects draws the 50 newest projects and offers the rest with one button, as a column of the board does with its cards; "Mostrar menos" goes back. With 50 projects or fewer nothing changes

## Reason

With every row drawn, checking 616 projects for accessibility took 16 s of a 30 s limit, and 25 s in CI, while the API answered in 116 ms and the page drew in 130 ms; with 50 rows the same scan took 1.4 s. Set aside: asking the scan for less detail (still 17 s), emptying the database between the suites (it hides what a long list costs) and paging in the API (nothing slow there). A project beyond the first 50 is one click away; the list has no search (Roadmap GAP-58)

---

This record is the row `ADR-029` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
