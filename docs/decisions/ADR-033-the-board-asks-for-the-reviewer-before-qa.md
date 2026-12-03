# ADR-033 — The board asks for the reviewer before QA

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/permissions.md, apps/web/src/app/shared/reviewer-dialog (Roadmap BUG-23)

## Decision

In a project that requires an independent reviewer (BR-013), dropping a card on QA asks who reviews it before anything is sent. The choices are the members who may approve QA other than the task's assignee, the reviewer the task had before or a single candidate comes chosen, cancelling leaves the card where it was, and with nobody to choose the board says why and sends nothing. A project that does not require a reviewer is asked nothing, and the API keeps enforcing the rule

## Reason

The board could never satisfy BR-013, so every drag to QA came back refused and the move had to be made from the task page (Roadmap BUG-23). Explaining that on the board would keep the refusal and add a second path for one move, and picking a reviewer by itself would ask someone to review without anyone having decided it. The dialog follows the one the board already opens when a task is sent back from QA

---

This record is the row `ADR-033` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
