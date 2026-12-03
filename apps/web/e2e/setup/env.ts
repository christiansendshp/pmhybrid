import path from 'node:path';

/**
 * Where the UI e2e suite runs (Roadmap TEST-02b, ADR-026). Everything here is
 * its own: the user's persistent stack answers on 3000/4200 with real data,
 * and the dev database `pmhybrid` holds the user's own projects, so the suite
 * never touches either. It uses a database of its own inside the same
 * development Postgres of `docker-compose.yml` (127.0.0.1:5436), distinct from
 * the api e2e suite's `pmhybrid_test` as well.
 */
export const E2E_API_PORT = Number(process.env.E2E_UI_API_PORT ?? 3100);
export const E2E_WEB_PORT = Number(process.env.E2E_UI_WEB_PORT ?? 4210);
export const E2E_API_URL = `http://localhost:${E2E_API_PORT}`;
export const E2E_WEB_URL = `http://localhost:${E2E_WEB_PORT}`;

/** The only database name the reset accepts; any other is refused. */
export const E2E_DATABASE_NAME = 'pmhybrid_e2e_ui';
export const E2E_DATABASE_URL =
  process.env.E2E_UI_DATABASE_URL ??
  `postgresql://pmhybrid:pmhybrid@localhost:5436/${E2E_DATABASE_NAME}?schema=public`;

export const WEB_DIR = path.resolve(__dirname, '..', '..');
export const REPO_ROOT = path.resolve(WEB_DIR, '..', '..');
export const API_DIR = path.join(REPO_ROOT, 'apps', 'api');

/**
 * The suite's scratch folder (gitignored). The API of the suite is confined to
 * it (`PROJECT_DOCS_BROWSE_ROOT`), so no project of the suite can read or write
 * a document anywhere else — not the repo's own `docs/`, not the demo documents
 * the seed writes for the dev database.
 */
export const WORK_DIR = path.join(WEB_DIR, 'e2e', '.work');
/** Copies of the demo documents the seeded projects point at during the suite. */
export const DOCS_COPY_DIR = path.join(WORK_DIR, 'docs');
/** Folders the tests create for their own projects (block 2, block 5). */
export const SCRATCH_PROJECTS_DIR = path.join(WORK_DIR, 'projects');
/** Where the seed writes the demo documents (shared with the dev database: read only). */
export const SEED_DEMO_DOCS_DIR = path.join(API_DIR, 'prisma', 'demo-projects');

export const AUTH_DIR = path.join(WEB_DIR, 'e2e', '.auth');

/** Throws unless the URL names exactly the suite's own database. */
export function assertE2eDatabase(url: string): void {
  let name: string;
  try {
    name = new URL(url).pathname.replace(/^\//, '');
  } catch {
    throw new Error('E2E UI: the database URL cannot be parsed; refusing to touch it.');
  }
  if (name !== E2E_DATABASE_NAME) {
    throw new Error(
      `E2E UI: refusing to reset database "${name}"; only "${E2E_DATABASE_NAME}" is the suite's own.`,
    );
  }
}
