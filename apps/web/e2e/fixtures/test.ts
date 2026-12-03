import path from 'node:path';
import {
  test as base,
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { AUTH_DIR, E2E_API_URL } from '../setup/env';
import { resetE2eDatabase } from '../setup/reset';
import type { RoleKey } from '../personas/personas';

/**
 * The web app reads the API address from `config.js` before it starts
 * (Roadmap IMPROVEMENT-02b). The suite's API is not on the development
 * default (3000 is the persistent stack), so every context the suite opens
 * serves its own `config.js` pointing at the suite's API.
 */
export async function pointAtSuiteApi(context: BrowserContext): Promise<void> {
  await context.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.__PMHYBRID__ = { apiBaseUrl: '${E2E_API_URL}' };`,
    }),
  );
}

export function authFile(role: RoleKey): string {
  return path.join(AUTH_DIR, `${role}.json`);
}

/** A page signed in as `role`, in a context of its own (for journeys that change hands). */
export async function openAs(browser: Browser, role: RoleKey): Promise<Page> {
  const context = await browser.newContext({
    storageState: authFile(role),
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    viewport: { width: 1440, height: 900 },
  });
  await pointAtSuiteApi(context);
  return context.newPage();
}

interface Fixtures {
  /** Opens a page as another role; closed with the test. */
  as: (role: RoleKey) => Promise<Page>;
}

/**
 * The API throttles 100 requests a minute per client, counted per route
 * (`@nestjs/throttler`, class + handler). A tight loop of 120 page loads
 * stayed under it (ADR-026), but a test that ever gets a 429 fails here with
 * that said plainly, instead of as a missing element somewhere downstream.
 */
function watchThrottling(page: Page, throttled: string[]): void {
  page.on('response', (response) => {
    if (response.status() === 429) throttled.push(new URL(response.url()).pathname);
  });
}

function assertNotThrottled(throttled: string[]): void {
  if (throttled.length > 0) {
    throw new Error(
      `La API limitó ${throttled.length} pedido(s) con 429 (${[...new Set(throttled)].join(', ')}): ` +
        'el test navegó más rápido que el límite por ruta de la API; navegar por enlaces en vez de recargar.',
    );
  }
}

export const test = base.extend<Fixtures>({
  context: async ({ context }, use) => {
    await pointAtSuiteApi(context);
    await use(context);
  },
  page: async ({ page }, use) => {
    const throttled: string[] = [];
    watchThrottling(page, throttled);
    await use(page);
    assertNotThrottled(throttled);
  },
  as: async ({ browser }, use) => {
    const opened: Page[] = [];
    const throttled: string[] = [];
    await use(async (role) => {
      const page = await openAs(browser, role);
      watchThrottling(page, throttled);
      opened.push(page);
      return page;
    });
    for (const page of opened) await page.context().close();
    assertNotThrottled(throttled);
  },
});

/** Signs the test's own page in as `role` (its saved session). */
export function useRole(role: RoleKey): void {
  test.use({ storageState: authFile(role) });
}

/**
 * Puts the seed's state back before a spec file (the personas and their roles
 * stay, so the saved sessions keep working). Call at the top of a describe.
 */
export function resetBeforeAll(): void {
  test.beforeAll(async () => {
    test.setTimeout(120_000);
    await resetE2eDatabase({ keepPersonas: true });
  });
}

/** A short unique suffix, so names a test creates never collide across runs. */
export function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export { expect };

/**
 * Signs a person in from the login page in a fresh context (for people a test
 * creates, who have no saved session). Returns the page, or the login page
 * itself when the sign-in is refused.
 */
export async function signInFresh(
  browser: Browser,
  email: string,
  password: string,
): Promise<Page> {
  const context = await browser.newContext({
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    viewport: { width: 1440, height: 900 },
  });
  await pointAtSuiteApi(context);
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  return page;
}

/**
 * Runs the scenario's own assertion where a known product bug (a `BUG-nn` row
 * of docs/Roadmap.md and docs/qa/reporte.md) makes it fail. Only this
 * assertion is expected to fail: every step before it runs as usual, so a
 * broken page object or setup still fails the test. When the assertion fails,
 * the bug is reproduced and the test goes on; when it passes, the bug is gone
 * and the test fails saying so, so the mark gets removed. Give the assertion a
 * short timeout: it is expected not to come true.
 */
export async function expectBug(
  id: string,
  summary: string,
  assertion: () => Promise<void>,
): Promise<void> {
  test.info().annotations.push({ type: 'bug', description: `${id}: ${summary}` });
  let reproduced = false;
  await test.step(`${id} (bug conocido): ${summary}`, async () => {
    try {
      await assertion();
    } catch {
      reproduced = true;
    }
  });
  if (!reproduced) {
    throw new Error(
      `${id} ya no se reproduce: la aserción del escenario pasó. Quitar expectBug() y cerrar ${id}.`,
    );
  }
}
