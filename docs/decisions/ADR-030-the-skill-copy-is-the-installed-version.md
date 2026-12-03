# ADR-030 — This repo's copy of the skill is the installed version

- **Status:** CONFIRMED
- **Date:** 2026-12-03
- **Detailed in:** .claude/skills/project-documentation/, docs/Roadmap.md (GAP-62)

## Decision

This repo's copy of the project-documentation skill (`.claude/skills/project-documentation`) is the globally installed version of the skill, file for file; it supersedes ADR-024, whose local change is no longer carried

## Reason

The copy was found uncommitted in the owner's working folder and the owner asked for that work to be integrated (Roadmap GAP-62). It reads the whole history once for the Features check, which is what ADR-024 patched by hand: `check` took 9 s on the integrated tree against 29 s before. Its Factory mode stays off while AGENTS.md has no `## Factory` section

---

This record is the row `ADR-030` of the decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md), which stays the compact form; a change to the decision is made in the table and here together.
