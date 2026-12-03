import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const configDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(configDir, '../..');

// Kept equal to e2e/setup/env.ts by convention (a sibling .mts config cannot
// import the CommonJS-transformed e2e sources without ESM/CJS friction; see the
// note in a11y/auth.setup.ts).
const API_PORT = Number(process.env.E2E_UI_API_PORT ?? 3100);
const WEB_PORT = Number(process.env.E2E_UI_WEB_PORT ?? 4210);
const DATABASE_URL =
  process.env.E2E_UI_DATABASE_URL ??
  'postgresql://pmhybrid:pmhybrid@localhost:5436/pmhybrid_e2e_ui?schema=public';
const WORK_DIR = path.join(configDir, 'e2e', '.work');

/**
 * The UI end-to-end suite (Roadmap TEST-02, ADR-026): PM Hub walked as its
 * people and agents use it, by role, in a real Chromium.
 *
 * It runs on a stack of its own — its own database (`pmhybrid_e2e_ui` in the
 * development Postgres of docker-compose.yml), the API on 3100 and the web on
 * 4210 — because 3000/4200 are the user's persistent stack and the dev
 * database `pmhybrid` holds the user's projects. The servers are never reused
 * unless E2E_UI_REUSE=1 says so (for iterating on a spec with both already up).
 *
 * The specs share one database and one API, and many of them move the same
 * seeded tasks, so they run one at a time (workers: 1); each spec file that
 * needs the seed's state resets it in its beforeAll.
 */
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results-e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-e2e' }]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 10_000,
  },
  projects: [
    { name: 'setup', testMatch: /setup[\\/]global\.setup\.ts/ },
    {
      name: 'e2e',
      testMatch: /specs[\\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      dependencies: ['setup'],
    },
  ],
  webServer: [
    {
      // Migrations first (they also create the database the first time), then the
      // API compiled once, without watch: a watch-mode server restarting during a
      // run is what made the a11y suite flaky (docs/testing.md).
      command: 'pnpm --filter api exec prisma migrate deploy && pnpm --filter api start',
      cwd: repoRoot,
      url: `http://localhost:${API_PORT}/health`,
      reuseExistingServer: process.env.E2E_UI_REUSE === '1',
      timeout: 240_000,
      env: {
        DATABASE_URL,
        PORT: String(API_PORT),
        CORS_ORIGINS: `http://localhost:${WEB_PORT}`,
        // Sync only when a test asks for it (the header's button), never on a timer.
        SYNC_SCHEDULER_ENABLED: 'false',
        // Every project of the suite lives under its scratch folder, and nowhere else.
        PROJECT_DOCS_BROWSE_ROOT: WORK_DIR,
      },
    },
    {
      command: `pnpm --filter web exec ng serve --port ${WEB_PORT}`,
      cwd: repoRoot,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: process.env.E2E_UI_REUSE === '1',
      timeout: 240_000,
    },
  ],
});
