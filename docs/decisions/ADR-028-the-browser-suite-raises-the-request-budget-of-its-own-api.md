# ADR-028 — The browser suite raises the request budget of its own API

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/testing.md, docs/Roadmap.md (GAP-56), apps/api/src/config/rate-limit.ts, apps/web/playwright.config.a11y.mts

## Decision

The API's request budget stays at 100 a minute for each route and client, and `RATE_LIMIT_PER_MINUTE` can change it: the browser accessibility suite raises it for the API it starts. In production it can only be lowered; a higher value stops the start

`playwright.config.a11y.mts` sets it for the API it starts, and only there; an API that was already running keeps its own. The `/mcp` route keeps the limit of its own (ADR-017).

## Reason

The suite opens pages far faster than a person, and each project page asks twice for the project: once its failing specs stopped waiting 30 s each, the API answered 429 and project pages fell back to the list of projects. Set aside: a single Playwright worker (still at the limit), waiting for the window to pass (a sleep), skipping the guard under test, and giving requests made-up client addresses. A deployment keeps the floor of protection of ADR-017 (Roadmap GAP-56)

---

This record is the row `ADR-028` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
