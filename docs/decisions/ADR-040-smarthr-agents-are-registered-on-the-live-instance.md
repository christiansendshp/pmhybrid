# ADR-040 — The owner authorized deploying develop and registering SMARTHR's agents

- **Status:** CONFIRMED
- **Date:** 2026-12-04
- **Detailed in:** docs/deployment.md, Upgrading; the TASK-24 and GAP-76 rows

## Decision

On 2026-12-04 the owner authorized, for TASK-24: backing up the live database, rebuilding the api and web containers of pmhybrid-prod from develop, and registering SMARTHR's agents in the app with the session the owner signs in. Every sync run is kept there (SYNC_RUN_RETENTION=0). The ledger names are three agents: Claude Sonnet (claude-sonnet-5-5, alias claude-sonnet-5), Claude Opus (claude-opus-5-5, alias claude-opus-5) and Gemini Flash (gemini-3.7-flash). This replaces ADR-025 for that registration; the rest of ADR-025 stands, and a later deploy or live write needs a new yes

## Reason

The owner asked for the changes to be implemented and chose these options when asked. The running images dated from 2026-10-26 and could not register agents. The new version's nightly clean-up would have deleted about 30000 old sync runs of the live database for good

---

This record is the row `ADR-040` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
