import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import { SEEDED_BOARD } from './seeded-board';

/**
 * Known, already-triaged violations we accept for now rather than block on
 * (Roadmap GAP-25's acceptance check explicitly allows "violations fixed or
 * logged as known limitations"). Keyed by page name -> axe rule ids. A new
 * violation not listed here still fails the run — this is a ratchet, not a
 * blanket suppression. See docs/Features.md's known-limitations entry for
 * why each one is deferred rather than fixed here.
 */
const KNOWN_VIOLATIONS: Record<string, string[]> = {};

async function checkA11y(page: Page, pageName: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze();

  const allowed = new Set(KNOWN_VIOLATIONS[pageName] ?? []);
  const unexpected = results.violations.filter((violation) => !allowed.has(violation.id));

  expect(
    unexpected,
    unexpected
      .map(
        (v) =>
          `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).join('\n  ')}`,
      )
      .join('\n\n'),
  ).toEqual([]);
}

test.describe('accessibility (Roadmap GAP-25)', () => {
  test('app shell + dashboard (auth surface, default landing page)', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Panel' })).toBeVisible();
    // The section of what is new since the last visit is the first thing under the title (Roadmap TASK-39).
    await expect(page.getByRole('heading', { name: 'Desde tu última visita' })).toBeVisible();
    await checkA11y(page, 'dashboard');
  });

  test('login (unauthenticated form surface)', async ({ page, context }) => {
    // Independent of the shared storageState — this page must be reachable
    // signed out.
    await context.clearCookies();
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    await checkA11y(page, 'login');
  });

  test('my projects (list/table surface)', async ({ page }) => {
    await page.goto('/projects');
    await expect(page.getByRole('heading', { name: 'Mis proyectos' })).toBeVisible();
    await checkA11y(page, 'my-projects');
  });

  test('docsPath folder picker (explorer dialog, Roadmap UX-05)', async ({ page }) => {
    await page.goto('/projects');
    await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
    await page.getByRole('button', { name: 'Explorar…' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Elegir carpeta de documentos' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Elegir esta carpeta' })).toBeEnabled();
    // The error text of the form behind the dialog fades in; axe must not read its colour half way (a flake
    // in a full run, never alone: the measured foreground was the page's own background).
    await page.waitForTimeout(600);
    await checkA11y(page, 'folder-picker');
  });

  test('kanban board (dense interactive surface)', async ({ page }) => {
    await page.goto('/projects');
    await page.locator('.projects__name').first().click();
    await expect(page.getByRole('heading', { name: 'Kanban' })).toBeVisible();
    await checkA11y(page, 'kanban');
  });

  test('documents viewer (read-heavy surface)', async ({ page }) => {
    await page.goto('/projects');
    await page.locator('.projects__name').first().click();
    await page.getByRole('link', { name: 'Documentos' }).click();
    await expect(page.getByRole('heading', { name: 'Documentos' })).toBeVisible();
    await checkA11y(page, 'documents');
  });

  test('project progress (bars and percentages, Roadmap UX-03b)', async ({ page }) => {
    await page.goto('/projects');
    await page.locator('.projects__name').first().click();
    await page.getByRole('link', { name: 'Progreso' }).click();
    await expect(page.getByRole('heading', { name: 'Fases y progreso' })).toBeVisible();
    await expect(page.getByRole('progressbar').first()).toBeVisible();
    await checkA11y(page, 'progress');
  });

  test('project pace (forecast, bars, burn-up and their tables, Roadmap TASK-37)', async ({ page }) => {
    await page.goto('/projects');
    await page.locator('.projects__name').first().click();
    await page.getByRole('link', { name: 'Seguimiento' }).click();
    await expect(page.getByRole('heading', { name: 'Seguimiento' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Cuándo termina el trabajo abierto' })).toBeVisible();
    await checkA11y(page, 'pace');
  });

  test('project risks (semaphore with words, signals, critical path, Roadmap TASK-45)', async ({ page }) => {
    await page.goto('/projects');
    await page.locator('.projects__name').first().click();
    await page.getByRole('link', { name: 'Riesgos' }).click();
    await expect(page.getByRole('heading', { name: 'Riesgos' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Semáforo' })).toBeVisible();
    await checkA11y(page, 'risks');
  });

  test('project report (sections, actions and the history table, Roadmap TASK-49)', async ({ page }) => {
    await page.goto('/projects');
    await page.locator('.projects__name').first().click();
    await page.getByRole('link', { name: 'Informe' }).click();
    await expect(page.getByRole('heading', { name: 'Informe', exact: true, level: 2 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copiar Markdown' })).toBeVisible();
    await checkA11y(page, 'report');
  });

  test('task detail (styled sections, breadcrumb, Roadmap UX-03c1)', async ({ page }) => {
    // The seeded project, so there is a card to open (Roadmap GAP-56).
    await page.goto(`/projects/${SEEDED_BOARD.id}/kanban`);
    await page.locator('.card__title').first().click();
    await expect(page.getByRole('navigation', { name: 'Ruta de navegación' })).toBeVisible();
    await checkA11y(page, 'task-detail');
  });

  // Every other signed-in route (Roadmap TEST-01d). The project routes use the
  // seeded project that has tasks (Roadmap GAP-56).
  const routes: { name: string; url: string; heading: string | RegExp }[] = [
    { name: 'workload', url: '/workload', heading: 'Carga de trabajo' },
    { name: 'team', url: '/team', heading: 'Equipo' },
    { name: 'roles', url: '/roles', heading: 'Roles' },
    { name: 'application settings (Roadmap GAP-39b)', url: '/settings', heading: 'Configuración' },
    { name: 'task list (Roadmap TASK-18)', url: `/projects/${SEEDED_BOARD.id}/list`, heading: 'Lista' },
    { name: 'review queue (Roadmap TASK-19)', url: `/projects/${SEEDED_BOARD.id}/review`, heading: 'En revisión' },
    { name: 'view by agent (Roadmap TASK-20)', url: `/projects/${SEEDED_BOARD.id}/agents`, heading: 'Por agente' },
    { name: 'timeline (Roadmap TASK-23)', url: `/projects/${SEEDED_BOARD.id}/timeline`, heading: 'Línea de tiempo' },
    { name: 'conflicts', url: `/projects/${SEEDED_BOARD.id}/conflicts`, heading: 'Conflictos' },
    { name: 'audit', url: `/projects/${SEEDED_BOARD.id}/audit`, heading: 'Auditoría' },
    { name: 'project settings', url: `/projects/${SEEDED_BOARD.id}/settings`, heading: 'Configuración' },
    { name: 'project page (members and roles)', url: `/projects/${SEEDED_BOARD.id}`, heading: SEEDED_BOARD.name },
  ];
  for (const route of routes) {
    test(`${route.name} (Roadmap TEST-01d)`, async ({ page }) => {
      await page.goto(route.url);
      await expect(page.getByRole('heading', { name: route.heading }).first()).toBeVisible();
      await checkA11y(page, route.name);
    });
  }
});
