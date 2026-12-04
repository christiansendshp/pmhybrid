# ADR-039 — The upgrades in the open dependency pull requests wait

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/testing.md, Continuous integration (Roadmap GAP-72)

## Decision

The upgrades Dependabot proposed in pull requests 4, 6, 16, 17 and 18, as they stood on 2026-12-03, are not taken in the current scope, and merging, closing or rebasing those pull requests stays with the repository's owner. Prisma 7 (4 and 6), the Angular group (17) and the tooling group (18) each need a migration of their own and become Roadmap rows when taken up. The NestJS group (16) needs a run on a newer base before it can be judged

## Reason

None is needed to clear a known advisory, since develop passes the production audit. 4 raises the Prisma client to 7 beside a version 5 CLI, so the client cannot be generated. 6 brings Prisma 7 with high advisories the audit reports, and its API image does not build. 17 needs TypeScript 6.0 in the web app, which is on 5.9. 18 brings TypeScript 7.0, which the Nest CLI and typescript-eslint do not support. 16 failed on two tests develop itself was failing at the commit its run merged, passing since e999e38

---

This record is the row `ADR-039` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
