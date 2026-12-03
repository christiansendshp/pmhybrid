import { test, expect, resetBeforeAll, useRole } from '../../fixtures/test';
import { pickOption } from '../../fixtures/material';
import { KanbanPage, STATUS_LABEL, type Status } from '../../pages/kanban.page';
import { MOBILE, PERSONAS, WEBSITE } from '../../personas/personas';
import type { Page } from '@playwright/test';

/**
 * Bloque 6 — Panel, Carga de trabajo y Progreso: lo que muestran coincide con
 * las tareas testigo del seed (docs/qa/inventario-datos.md): en Website
 * Relaunch y Mobile App hay 13 tareas (subtareas incluidas): 3 PENDIENTE,
 * 1 ASIGNADA, 3 EN DESARROLLO, 1 QA y 5 TERMINADA, y 2 bloqueadas (WR-5, MA-4).
 */
resetBeforeAll();

async function expectSeededSummary(page: Page) {
  await page.goto('/dashboard');
  const summary = page.getByRole('region', { name: 'Resumen' });
  await expect(summary).toBeVisible();
  await expect(summary).toContainText('2proyectos activos');
  await expect(summary).toContainText('13tareas totales');
  const counts = summary.locator('ul.status-counts > li');
  await expect(counts).toHaveText([
    '3 Pendiente',
    '1 Asignada',
    '3 En desarrollo',
    '1 QA',
    '5 Terminada',
    '2 bloqueadas',
  ]);
}

test.describe('Panel', () => {
  test('la PM ve en el Panel los totales de sus dos proyectos', async ({ as }) => {
    await expectSeededSummary(await as('pm'));
  });

  test('una VIEWER de los mismos proyectos ve los mismos totales', async ({ as }) => {
    await expectSeededSummary(await as('viewer'));
  });
});

test.describe('Carga de trabajo', () => {
  useRole('admin');

  const table = (page: Page) => page.getByRole('table', { name: 'Carga de trabajo' });
  async function choose(page: Page, filter: string, option: string) {
    const filters = page.getByRole('search', { name: 'Filtros de carga de trabajo' });
    await pickOption(page, filters, filter, option);
  }

  test('filtrar por proyecto y por agentes muestra el trabajo de cada agente', async ({ page }) => {
    await page.goto('/workload');
    await expect(table(page)).toBeVisible();
    await choose(page, 'Proyecto', MOBILE.name);
    await choose(page, 'Personas o agentes', 'Agentes IA');
    const rows = table(page).getByRole('row');
    await expect(
      rows.filter({ hasText: 'Demo Agent' }).filter({ hasText: 'Implement auth flow' }),
    ).toContainText('EN DESARROLLO');
    await expect(
      rows.filter({ hasText: 'Codex' }).filter({ hasText: 'Implement payments' }),
    ).toContainText('QA');
    await expect(
      rows.filter({ hasText: 'Codex' }).filter({ hasText: 'Write payments tests' }),
    ).toContainText('TERMINADA');
    await expect(rows.filter({ hasText: 'Ana García' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toBeVisible();
  });

  test('las personas sin tareas aparecen como ociosas', async ({ page }) => {
    await page.goto('/workload');
    await choose(page, 'Proyecto', MOBILE.name);
    await choose(page, 'Personas o agentes', 'Personas');
    const rows = table(page).getByRole('row');
    for (const persona of [PERSONAS.qa, PERSONAS.viewer, PERSONAS.outsider]) {
      await expect(rows.filter({ hasText: persona.displayName })).toContainText(
        'Sin tareas asignadas',
      );
    }
    await expect(
      rows.filter({ hasText: 'Demo Human' }).filter({ hasText: 'Define API contracts' }),
    ).toBeVisible();
    await expect(page.getByText(/\d+ inactivos?/)).toBeVisible();
  });

  test('filtrar por estado EN DESARROLLO muestra las tres tareas en desarrollo', async ({
    page,
  }) => {
    await page.goto('/workload');
    await choose(page, 'Estado', 'EN DESARROLLO');
    const rows = table(page).getByRole('row');
    for (const task of ['Build design system', 'Typography scale', 'Implement auth flow']) {
      await expect(rows.filter({ hasText: task })).toContainText('EN DESARROLLO');
    }
    await expect(page.getByText(/· 3 tareas ·/)).toBeVisible();
  });
});

test.describe('Progreso', () => {
  useRole('viewer');

  /** "3 PENDIENTE" style counts of the project node of the Progress page. */
  async function progressCounts(page: Page): Promise<Record<string, number>> {
    const node = page.locator('section.progress-node').first();
    const items = await node.locator('ul.status-counts > li').allTextContents();
    return Object.fromEntries(
      items.map((text) => {
        const [count, ...label] = text.trim().split(/\s+/);
        return [label.join(' '), Number(count)];
      }),
    );
  }

  test('los conteos de Progreso coinciden con las columnas del tablero', async ({ page }) => {
    await page.goto(`/projects/${WEBSITE.id}/progress`);
    await expect(page.getByRole('progressbar', { name: 'Progreso del proyecto' })).toBeVisible();
    const counts = await progressCounts(page);

    const kanban = new KanbanPage(page);
    await kanban.goto(WEBSITE.id);
    for (const status of Object.keys(STATUS_LABEL) as Status[]) {
      const title = (await kanban.columnTitle(status).textContent()) ?? '';
      const onBoard = Number(title.replace(STATUS_LABEL[status], '').trim().split(/\D/)[0] || 0);
      expect(counts[STATUS_LABEL[status]], `columna ${status}`).toBe(onBoard);
    }
  });

  test('la fase Discovery, con sus dos tareas terminadas, está al 100 %', async ({ page }) => {
    await page.goto(`/projects/${WEBSITE.id}/progress`);
    await expect(page.getByRole('progressbar', { name: 'Progreso de Discovery' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
    await expect(
      page.getByRole('progressbar', { name: 'Progreso de Kickoff workshop' }),
    ).toHaveAttribute('aria-valuenow', '100');
  });
});
