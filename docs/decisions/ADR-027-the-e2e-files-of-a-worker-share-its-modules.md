# ADR-027 — The e2e files of a worker share its modules

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/testing.md, docs/Roadmap.md (GAP-52), apps/api/vitest.config.e2e.ts

## Decision

The API e2e suite runs with `isolate: false`: a worker loads the application's modules once for all the files it runs. Each test still boots its own application; a spec puts back what it changes outside it and does not use `vi.mock`

Each file still opens and ends its own shared Prisma client: `test/setup-shared-prisma.ts` runs before every file, so what it patches goes in once per worker.

## Reason

A full validation over five minutes asks for an optimization (one run on 2026-12-03 took 308 s), and the e2e step, the longest, was CPU bound: on 20 logical cores it took 168 to 212 s for unchanged code, with 343 to 531 s of its worker time spent importing the application again in each of the 87 files. Sharing the modules brought it to 115 s with the same 751 tests. Set aside: `synchronous_commit=off` on the test database, Vitest's file system module cache and 16 workers instead of 12 stayed within the run to run noise or made each test a quarter slower; a template database for the reset would have needed its own cache invalidation. The cost is that one file can now disturb another: checked with three runs in shuffled file order, one with four workers and one with coverage, all 751 passing, and at most 63 of the server's 100 connections

---

This record is the row `ADR-027` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
