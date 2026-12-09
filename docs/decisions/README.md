# Decisions

One file per architecture decision record, each the long form of a row of the
decision table in [`docs/Stack_Tecnologies.md`](../Stack_Tecnologies.md). Code
and documents cite them by id (`ADR-002`).

| ID                                                                               | Date       | Status    | Decision                                                                                |
| -------------------------------------------------------------------------------- | ---------- | --------- | --------------------------------------------------------------------------------------- |
| [ADR-001](ADR-001-managed-projects-documents-stay-the-write-target.md)           | 2026-09-14 | CONFIRMED | Managed projects' documents stay the write target; the richer model lives in PostgreSQL |
| [ADR-002](ADR-002-kanban-status-is-written-verbatim-into.md)                     | 2026-09-14 | CONFIRMED | Kanban status is written verbatim into the Roadmap Status cell                          |
| [ADR-003](ADR-003-api-test-tooling-swc-under-vitest.md)                          | 2026-09-14 | CONFIRMED | API test tooling: swc under Vitest, and CI mode for the migrate script                  |
| [ADR-004](ADR-004-passwords-are-hashed-with-argon2id.md)                         | 2026-09-14 | CONFIRMED | Passwords are hashed with argon2id                                                      |
| [ADR-005](ADR-005-refresh-tokens-are-stateless-jwts.md)                          | 2026-09-14 | CONFIRMED | Refresh tokens are stateless JWTs                                                       |
| [ADR-006](ADR-006-the-web-keeps-the-access-token.md)                             | 2026-09-14 | CONFIRMED | The web keeps the access token in memory and the refresh token in localStorage          |
| [ADR-007](ADR-007-actor-administration-is-gated-by-a-global.md)                  | 2026-09-15 | CONFIRMED | Actor administration is gated by a global actors.manage permission                      |
| [ADR-008](ADR-008-jwtstrategy-re-reads-actor-isactive-on-every.md)               | 2026-09-15 | CONFIRMED | JwtStrategy re-reads Actor.isActive on every request                                    |
| [ADR-009](ADR-009-agent-api-keys-are-hashed-with-sha.md)                         | 2026-09-15 | CONFIRMED | Agent API keys are hashed with SHA-256                                                  |
| [ADR-010](ADR-010-themeservice-switches-light-and-dark-through-color.md)         | 2026-09-16 | CONFIRMED | ThemeService switches light and dark through color-scheme                               |
| [ADR-011](ADR-011-local-e2e-runs-against-a-separate-pmhybrid.md)                 | 2026-09-16 | CONFIRMED | Local e2e runs against a separate pmhybrid_test database                                |
| [ADR-012](ADR-012-the-api-dev-scripts-compile-through-tsconfig.md)               | 2026-09-17 | CONFIRMED | The API dev scripts compile through tsconfig.watch.json                                 |
| [ADR-013](ADR-013-githubgitprovider-is-selected-process-wide-by-git.md)          | 2026-09-18 | CONFIRMED | GitHubGitProvider is selected process-wide by GIT_PROVIDER_TYPE                         |
| [ADR-014](ADR-014-the-accessibility-check-is-a-playwright.md)                    | 2026-09-18 | CONFIRMED | The accessibility check is a Playwright and axe suite                                   |
| [ADR-015](ADR-015-live-notifications-are-pushed-over-websockets.md)              | 2026-09-18 | CONFIRMED | Live notifications are pushed over WebSockets                                           |
| [ADR-016](ADR-016-github-webhook-ingestion.md)                                   | 2026-09-18 | CONFIRMED | GitHub webhook ingestion                                                                |
| [ADR-017](ADR-017-an-mcp-server-for-agent-task-operations.md)                    | 2026-09-18 | CONFIRMED | An MCP server for agent task operations                                                 |
| [ADR-018](ADR-018-investigation-before-rewriting-the-parsers.md)                 | 2026-09-18 | CONFIRMED | Investigation before rewriting the parsers for the skill's v2 schema                    |
| [ADR-019](ADR-019-task-comments.md)                                              | 2026-09-18 | CONFIRMED | Task comments                                                                           |
| [ADR-020](ADR-020-llm-normalization-of-long-roadmap-titles.md)                   | 2026-10-05 | CONFIRMED | LLM normalization of long Roadmap titles                                                |
| [ADR-021](ADR-021-docspath-picker-explorer-over-documents.md)                    | 2026-10-08 | CONFIRMED | The docsPath picker is a folder explorer over the user's Documents                      |
| [ADR-022](ADR-022-latest-skill-roadmaps-hold-the-skills-status-word.md)          | 2026-09-17 | CONFIRMED | A Roadmap of the latest skill holds the skill's status word (supersedes ADR-002 there)  |
| [ADR-023](ADR-023-the-skills-tables-and-prettier-skips-them.md)                  | 2026-10-16 | CONFIRMED | This repo's own documents follow the latest skill's tables, and prettier skips them     |
| [ADR-024](ADR-024-the-skill-copy-searches-the-archives-with-one-grep.md)         | 2026-10-26 | CONFIRMED | This repo's copy of the skill searches the archives with one grep                       |
| [ADR-025](ADR-025-blocked-rows-are-pause-with-bloqueo.md)                        | 2026-11-05 | CONFIRMED | A blocked task is a PAUSE row with category BLOQUEO (vanished rows: see ADR-041)        |
| [ADR-026](ADR-026-the-ui-e2e-suite-runs-on-a-stack-of-its-own.md)                | 2026-11-20 | CONFIRMED | The UI e2e suite runs on its own database, ports and document copies                    |
| [ADR-027](ADR-027-the-e2e-files-of-a-worker-share-its-modules.md)                | 2026-12-03 | CONFIRMED | The e2e files of a worker share its modules                                             |
| [ADR-028](ADR-028-the-browser-suite-raises-the-request-budget-of-its-own-api.md) | 2026-12-03 | CONFIRMED | The browser suite raises the request budget of its own API                              |
| [ADR-029](ADR-029-my-projects-shows-the-first-fifty-projects.md)                 | 2026-12-03 | CONFIRMED | My Projects shows the first fifty projects                                              |
| [ADR-030](ADR-030-the-skill-copy-is-the-installed-version.md)                    | 2026-12-03 | CONFIRMED | The skill copy is the installed version (supersedes ADR-024)                            |
| [ADR-031](ADR-031-moves-without-a-ledger-entry-reach-the-row.md)                 | 2026-12-03 | CONFIRMED | Moves without a ledger entry reach the Roadmap row                                      |
| [ADR-032](ADR-032-a-manual-sync-takes-task-write.md)                             | 2026-12-03 | CONFIRMED | A manual synchronization takes task.write                                               |
| [ADR-033](ADR-033-the-board-asks-for-the-reviewer-before-qa.md)                  | 2026-12-03 | CONFIRMED | The board asks for the reviewer before a move to QA                                     |
| [ADR-034](ADR-034-a-removed-member-leaves-the-roadmap-owner.md)                  | 2026-12-03 | CONFIRMED | A removed member leaves the owner of the rows they held                                 |
| [ADR-035](ADR-035-tests-are-type-checked-by-their-own-command.md)                | 2026-12-03 | CONFIRMED | Tests, seed, scripts and Playwright suites are type-checked by pnpm typecheck           |
| [ADR-036](ADR-036-nobody-removes-themselves-from-the-project-header.md)          | 2026-12-03 | CONFIRMED | The project header removes any member but the person signed in                          |
| [ADR-037](ADR-037-limitations-accepted-for-the-current-scope.md)                 | 2026-12-03 | CONFIRMED | Four documented limitations are accepted as they are                                    |
| [ADR-038](ADR-038-the-sync-stores-every-unstored-ledger-entry.md)                | 2026-12-03 | CONFIRMED | The sync stores every unstored ledger entry, whether or not the file changed            |
| [ADR-039](ADR-039-the-open-dependency-pull-requests-wait.md)                     | 2026-12-03 | CONFIRMED | The open dependency pull requests are not taken in the current scope                    |
| [ADR-040](ADR-040-smarthr-agents-are-registered-on-the-live-instance.md)         | 2026-12-04 | CONFIRMED | SMARTHR's agents are registered on the live instance with the owner's yes               |
| [ADR-041](ADR-041-a-line-that-leaves-the-roadmap-removes-its-task.md)            | 2026-12-04 | CONFIRMED | A Roadmap line that leaves with no DONE entry marks its task ELIMINADA, reversibly      |
| [ADR-042](ADR-042-a-phase-or-epic-that-leaves-the-roadmap-is-removed.md)         | 2026-12-09 | CONFIRMED | A phase or an epic whose entry leaves the Roadmap unfinished is removed, reversibly     |
