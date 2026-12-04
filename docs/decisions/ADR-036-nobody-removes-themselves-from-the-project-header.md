# ADR-036 — Nobody takes themselves out of a project from its header

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/qa/mapa-funcional.md, A-02 (Roadmap GAP-67)

## Decision

The project header offers removing every member to whoever holds project.members.manage, except the person signed in, who gets no control on their own card. The removal is asked about on the card first, saying what happens to the roles and the open tasks, and the API is unchanged: it still accepts a member removing themselves

## Reason

Every project route needs an active membership, so whoever removed themselves would lose the page they did it from and could leave the project with nobody able to manage its members. Leaving a project is a different action from managing others, and it can be offered later without undoing this

---

This record is the row `ADR-036` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
