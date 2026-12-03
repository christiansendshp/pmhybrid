# ADR-026 — The UI e2e suite runs on a stack of its own

- **Status:** CONFIRMED
- **Date:** 2026-11-20
- **Detailed in:** docs/testing.md (UI e2e suite), docs/qa/, docs/Roadmap.md (TEST-02, TEST-02b)

## Decision

The UI e2e suite (`apps/web/e2e`, Playwright, Roadmap TEST-02) runs on a stack of its own: the database `pmhybrid_e2e_ui` inside the development Postgres of `docker-compose.yml`, the API on 3100 (compiled once, no watch, `SYNC_SCHEDULER_ENABLED=false`, `PROJECT_DOCS_BROWSE_ROOT` confined to `apps/web/e2e/.work`) and the web on 4210, with `config.js` served by the test to point at that API; one worker, and a reset that truncates every table but the actors and the role catalog, deletes what the specs created, re-seeds, and points the demo projects at copies of their documents

## Reason

Ports 3000/4200 are the user's persistent stack (real projects, a stored LLM key) and the dev database `pmhybrid` holds the user's own projects (SMARTRH among them), so neither may be reset or written by tests; `pmhybrid_test` belongs to the api e2e suite, which resets it on every run. A re-seed is not a reset (the seed upserts with `update: {}`, member removal and deactivation are soft, role permissions are only added), hence truncate then seed; the actors are kept so the sessions saved per role stay valid across a spec-level reset. The demo projects point at `apps/api/prisma/demo-projects` (shared with the dev database) and `pmhybrid-self` at the repo's own `docs/`, so every write-back of a UI edit would land there; the copies and the confined root make that impossible. The specs move the same seeded tasks, so they run one at a time. The API's throttle (100 requests a minute per client) is counted per route (class and handler, @nestjs/throttler 6), for every project and person alike: a loop of 120 page loads in 114 s stayed under it, but the first full run hit it on GET /projects/:id when one spec reloaded project pages for four roles within seconds, so specs move inside a project through its links, as a person does, and a fixture fails any test that gets a 429, saying so; no knob was added to the API

---

This record is the row `ADR-026` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
