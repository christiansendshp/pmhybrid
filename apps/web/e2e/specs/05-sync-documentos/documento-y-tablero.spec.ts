import { test, expect, resetBeforeAll, uniqueSuffix, useRole } from '../../fixtures/test';
import { DEMO_DOCS, editDoc, readDoc } from '../../fixtures/docs';
import { KanbanPage } from '../../pages/kanban.page';
import { ProjectShell } from '../../pages/project-shell.page';
import { TaskDetailPage, seededTaskId } from '../../pages/task-detail.page';
import { WEBSITE } from '../../personas/personas';

/**
 * Bloque 5 — El documento manda hacia el tablero (sincronizar) y el tablero
 * escribe en el documento (write-back). Todo sobre la copia del Roadmap de
 * Website Relaunch en `apps/web/e2e/.work/docs/website-relaunch/`.
 */
resetBeforeAll();
useRole('admin');

const syncLine = (page: import('@playwright/test').Page) =>
  page.getByRole('status').filter({ hasText: /Última sincronización|Sin sincronizar todavía/ });

test('una fila nueva y un título cambiado en el Roadmap aparecen en el tablero al sincronizar', async ({
  page,
}) => {
  const shell = new ProjectShell(page);
  const kanban = new KanbanPage(page);
  const newTitle = `Accessibility audit ${uniqueSuffix()}`;

  await test.step('Dado Website Relaunch recién sincronizado con su Roadmap', async () => {
    await shell.goto(WEBSITE.id);
    await expect(syncLine(page)).toHaveText('Sin sincronizar todavía');
    await shell.syncNow();
    await expect(syncLine(page)).toContainText('Última sincronización correcta');
  });
  await test.step('Cuando alguien agrega WR-7 y renombra WR-4 en el Roadmap', async () => {
    editDoc(
      DEMO_DOCS.website,
      'Roadmap.md',
      '| WR-6 | Launch checklist | All launch checklist items verified | PENDIENTE | WR-4 |',
      `| WR-6 | Launch checklist | All launch checklist items verified | PENDIENTE | WR-4 |\n| WR-7 | ${newTitle} | Key pages pass WCAG AA | PENDIENTE | — |`,
    );
    editDoc(
      DEMO_DOCS.website,
      'Roadmap.md',
      '| WR-4 | Migrate blog content |',
      '| WR-4 | Migrate blog and news content |',
    );
  });
  await test.step('Y el OWNER sincroniza desde el header', async () => {
    await shell.syncNow();
    await expect(syncLine(page)).toContainText('Última sincronización correcta');
    await expect(syncLine(page)).toContainText('1 creadas');
    await expect(syncLine(page)).toContainText('0 conflictos');
  });
  await test.step('Entonces el tablero muestra WR-7 en PENDIENTE y WR-4 con su título nuevo', async () => {
    await kanban.goto(WEBSITE.id);
    await expect(kanban.cardIn('PENDIENTE', 'WR-7')).toContainText(newTitle);
    await expect(kanban.card('WR-4')).toContainText('Migrate blog and news content');
  });
});

test('editar una tarea en la UI reescribe su fila del Roadmap, sin duplicarla', async ({
  page,
}) => {
  const shell = new ProjectShell(page);
  const detail = new TaskDetailPage(page);
  const title = `Define sitemap and navigation ${uniqueSuffix()}`;

  await shell.goto(WEBSITE.id);
  await shell.syncNow();
  await test.step('Cuando el OWNER cambia título y criterio de WR-2 en su detalle', async () => {
    await detail.goto(WEBSITE.id, seededTaskId(WEBSITE.id, 'WR-2'));
    await detail.edit(async (form) => {
      await form.getByLabel('Título').fill(title);
      await form.getByLabel('Criterio de aceptación').fill('Sitemap and menus approved');
    });
    await expect(detail.title).toHaveText(title);
  });
  await test.step('Entonces la fila WR-2 del Roadmap tiene los dos valores nuevos y sigue siendo una sola', async () => {
    const roadmap = readDoc(DEMO_DOCS.website, 'Roadmap.md');
    const rows = roadmap.split('\n').filter((line) => line.startsWith('| WR-2 |'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain(`| ${title} |`);
    expect(rows[0]).toContain('| Sitemap and menus approved |');
    expect(rows[0]).toContain('| TERMINADA |');
  });
  await test.step('Y la vista Documentos lo muestra al buscarlo', async () => {
    await page.goto(`/projects/${WEBSITE.id}/documents`);
    await page.getByLabel('Buscar en este documento').fill('Sitemap and menus');
    const content = page.getByRole('region', { name: 'Contenido del documento' });
    await expect(content.locator('mark')).toHaveCount(1);
    await expect(page.getByRole('status').filter({ hasText: /línea coincidente/ })).toHaveText(
      '1 línea coincidente',
    );
  });
});

test('sincronizar desde el header actualiza el tablero que se está mirando', async ({ page }) => {
  const shell = new ProjectShell(page);
  const kanban = new KanbanPage(page);
  const newTitle = `Cookie banner ${uniqueSuffix()}`;
  await kanban.goto(WEBSITE.id);
  await shell.syncNow();
  editDoc(
    DEMO_DOCS.website,
    'Roadmap.md',
    '| WR-6 | Launch checklist | All launch checklist items verified | PENDIENTE | WR-4 |',
    `| WR-6 | Launch checklist | All launch checklist items verified | PENDIENTE | WR-4 |\n| WR-8 | ${newTitle} | Consent stored per visitor | PENDIENTE | — |`,
  );
  await test.step('Cuando el OWNER sincroniza con el tablero abierto, entonces la tarea nueva aparece sin recargar', async () => {
    await shell.syncNow();
    await expect(
      page.getByRole('status').filter({ hasText: 'Última sincronización' }),
    ).toContainText('1 creadas');
    await expect(kanban.card(newTitle)).toBeVisible({ timeout: 5_000 });
  });
  await test.step('Y al volver a abrir el tablero la tarea sí está (sincronizó bien)', async () => {
    await kanban.goto(WEBSITE.id);
    await expect(kanban.card(newTitle)).toBeVisible();
  });
});
