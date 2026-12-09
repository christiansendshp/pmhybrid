# Agents log

Append-only ledger and the source of truth for task ownership. Older
segments live in `docs/history/`.

## Entry format

```markdown
## [YYYY-MM-DDTHH:mm:ssZ] | agent | TASK-ID | IN_PROGRESS | Name
- Summary: what the agent will do or did
- Files: paths or component names (optional)
- Verify: command and result, or "pending" (required for DONE and REVIEW)
- Pause: CATEGORY - detail (required for PAUSE)
- Handoff: reviewer agent or role (optional, REVIEW)
- Review: PASS|FAIL - detail (optional, REVIEW)
- Assign: agent (required for ASSIGNED)
```

## Previous segment

- Archive: `docs/history/Agentslog-20261209-002.md`
- SHA-256: `a7df97a3e068dba46df3cff05719399557481cd22ffdc23be16d18e05ddff834`

## Entries

## [2026-12-04T15:03:52Z] | claude-sonnet-5-5 | TASK-24 | PAUSE | Register the agents of SMARTHR with their aliases
- Summary: carried forward from docs/history/Agentslog-20261209-002.md at rotation
- Pause: BLOQUEO - see docs/history/Agentslog-20261209-002.md for detail

## [2026-10-26T23:32:46Z] | claude-sonnet-5-5 | FEATURE-10 | PAUSE | Agents identify themselves, and the app knows who they are
- Summary: carried forward from docs/history/Agentslog-20261209-002.md at rotation
- Pause: BLOQUEO - see docs/history/Agentslog-20261209-002.md for detail

## [2026-10-26T23:32:48Z] | claude-sonnet-5-5 | EPIC-02 | PAUSE | Agent identity, development and QA on the Kanban, more views
- Summary: carried forward from docs/history/Agentslog-20261209-002.md at rotation
- Pause: BLOQUEO - see docs/history/Agentslog-20261209-002.md for detail

## [2026-12-09T12:24:33Z] | claude-sonnet-5-5 | GAP-84 | PAUSE | Move tar to 8 once the Angular CLI does
- Summary: carried forward from docs/history/Agentslog-20261209-002.md at rotation
- Pause: BLOQUEO - see docs/history/Agentslog-20261209-002.md for detail
