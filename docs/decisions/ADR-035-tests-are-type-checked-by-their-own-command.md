# ADR-035 — Tests are type-checked by their own command

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** docs/testing.md (Roadmap GAP-65)

## Decision

pnpm typecheck at the root builds shared-types and then type-checks every package that declares a typecheck script: the API's source, tests, seed, scripts and Vitest configs through apps/api/tsconfig.typecheck.json, and the web application, its specs, its UI e2e suite and its accessibility suite through the app, spec, e2e and tools configs. CI runs it after the build. The build configs stay as they were

## Reason

The builds leave the tests out and Vitest does not check types, so 92 type errors had piled up in the API tests while every gate stayed green, and the standing validation names a typecheck step the repository did not have. Folding the tests into the build configs would change what ships; a separate command only reads

---

This record is the row `ADR-035` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
