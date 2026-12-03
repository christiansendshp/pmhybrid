import { readFileSync } from 'node:fs';
import { test, expect, resetBeforeAll, uniqueSuffix, useRole } from '../../fixtures/test';
import { isoDay } from '../../fixtures/docs';
import { KanbanPage } from '../../pages/kanban.page';
import { MOBILE, WEBSITE } from '../../personas/personas';

/**
 * Bloque 6 — Las vistas de seguimiento de un proyecto (Línea de tiempo,
 * Seguimiento, Riesgos, Esperando, Por agente, Informe) contra las tareas
 * testigo del seed.
 */
resetBeforeAll();

test.describe('vistas del tablero', () => {
  useRole('pm');

  test('Línea de tiempo agrupa las tareas por fase', async ({ page }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(WEBSITE.id, 'timeline');
    const discovery = page.getByRole('region', { name: /Discovery 2 tareas/ });
    await expect(discovery).toBeVisible();
    await expect(discovery.getByRole('link', { name: /WR-1 Kickoff workshop/ })).toBeVisible();
    await expect(discovery.getByRole('link', { name: /WR-2 Define sitemap/ })).toBeVisible();
    const launch = page.getByRole('region', { name: /Launch 1 tarea/ });
    // WR-6 is PENDIENTE: a phase with nothing started draws no bar, and says so.
    await expect(launch).toContainText('ninguna tarea iniciada');
    await expect(launch).toContainText(
      'Ninguna de estas tareas se inició: no hay nada que dibujar.',
    );
  });

  test('Esperando muestra la tarea bloqueada con su motivo y la decisión que necesita', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(WEBSITE.id, 'waiting');
    const wr5 = page.locator('li[data-kind="BLOCKED"]').filter({ hasText: 'WR-5' });
    await expect(wr5).toContainText('Bloqueada');
    await expect(wr5).toContainText('Esperando aprobación legal del equipo de marketing');
    await expect(wr5).toContainText(
      'Necesita: ¿Se puede usar el texto de marketing actual sin revisión adicional?',
    );
  });

  test('Por agente reparte las tareas de Mobile App en un carril por agente', async ({ page }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(MOBILE.id, 'agents');
    const codex = page.getByRole('region', { name: /^Codex Agente IA.*2 tareas/ });
    await expect(codex.getByRole('link', { name: /MA-3 Implement payments/ })).toBeVisible();
    const demoAgent = page.getByRole('region', { name: /^Demo Agent Agente IA.*1 tarea/ });
    await expect(demoAgent.getByRole('link', { name: /MA-2 Implement auth flow/ })).toBeVisible();
    await expect(page.getByText(/2 tareas sin agente/)).toBeVisible();
  });
});

test.describe('Seguimiento y Riesgos', () => {
  useRole('pm');

  test('Seguimiento no estima fecha sin dos semanas completas de historia (BR-016)', async ({
    page,
  }) => {
    await page.goto(`/projects/${WEBSITE.id}/pace`);
    await expect(page.getByRole('heading', { name: 'Seguimiento', level: 2 })).toBeVisible();
    await expect(page.locator('.pace-forecast')).toHaveText(
      'No hay historia suficiente para estimar cuándo termina el trabajo: hacen falta al menos 2 semanas completas desde la primera tarea.',
    );
  });

  test('Riesgos muestra el camino crítico WR-3 → WR-4 → WR-6 y ninguna señal', async ({ page }) => {
    await page.goto(`/projects/${WEBSITE.id}/risks`);
    await expect(page.getByText('No hay señales de riesgo en el trabajo abierto.')).toBeVisible();
    await expect(
      page.getByText(/La cadena más larga de trabajo abierto tiene 3 tareas/),
    ).toContainText(/WR-3.*→.*WR-4.*→.*WR-6/);
  });

  test('una tarea vencida aparece en Riesgos como fuera de plazo y apaga el verde del proyecto', async ({
    page,
  }) => {
    const title = `Store listing ${uniqueSuffix()}`;
    const kanban = new KanbanPage(page);
    await kanban.goto(MOBILE.id);
    await kanban.createTask({ title, dueDate: isoDay(-2) });

    await page.goto(`/projects/${MOBILE.id}/risks`);
    const late = page.locator('section, div').filter({
      has: page.getByRole('heading', { name: /^Fuera de plazo \(1\)/, level: 4 }),
    });
    await expect(late.getByRole('link', { name: new RegExp(title) }).first()).toBeVisible();
    const projectRow = page
      .getByRole('table')
      .first()
      .getByRole('row')
      .filter({ hasText: 'Todo el proyecto' });
    await expect(projectRow).toContainText('1 fuera de plazo');
    await expect(projectRow).not.toContainText('Verde');
  });
});

test.describe('Informe', () => {
  useRole('viewer');

  test('el Informe de la semana se lee y se descarga en Markdown', async ({ page }) => {
    await page.goto(`/projects/${MOBILE.id}/report`);
    const report = page.getByRole('article', { name: 'Informe de estado' });
    await expect(report).toBeVisible();
    await expect(report.getByRole('heading', { level: 4 })).toContainText(MOBILE.name);

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar .md' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^informe-mobile-app-revamp-\d{4}-\d{2}-\d{2}\.md$/);
    const text = readFileSync((await file.path())!, 'utf-8');
    expect(text).toContain(MOBILE.name);
    expect(text).not.toMatch(/<[a-z][^>]*>/i);
  });
});
