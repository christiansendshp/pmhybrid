import { test, expect, resetBeforeAll, uniqueSuffix } from '../../fixtures/test';
import { DEMO_DOCS, editDoc, readDoc } from '../../fixtures/docs';
import { ConflictsPage } from '../../pages/conflicts.page';
import { MyProjectsPage } from '../../pages/my-projects.page';
import { Notifications } from '../../pages/notifications.page';
import { ProjectShell } from '../../pages/project-shell.page';
import { TaskDetailPage, seededTaskId } from '../../pages/task-detail.page';
import { WEBSITE } from '../../personas/personas';
import type { Page } from '@playwright/test';

/**
 * Bloque 5 — Edición simultánea: la misma celda cambia en el documento y en
 * la UI entre dos sincronizaciones. La escritura de la UI se aplaza, la
 * siguiente sincronización levanta un conflicto con el diff campo a campo, y
 * quien tiene `conflict.resolve` elige un lado. Los miembros reciben el aviso
 * en la campana, por push, sin recargar.
 */
resetBeforeAll();

/** Edits WR-n's title in the document copy and, before any sync, in the UI. */
async function editBothSides(page: Page, id: string, docTitle: string, uiTitle: string) {
  const roadmap = readDoc(DEMO_DOCS.website, 'Roadmap.md');
  const row = roadmap.split('\n').find((line) => line.startsWith(`| ${id} |`))!;
  const current = row.split(' | ')[1];
  editDoc(DEMO_DOCS.website, 'Roadmap.md', `| ${id} | ${current} |`, `| ${id} | ${docTitle} |`);
  const detail = new TaskDetailPage(page);
  await detail.goto(WEBSITE.id, seededTaskId(WEBSITE.id, id));
  await detail.edit(async (form) => {
    await form.getByLabel('Título').fill(uiTitle);
  });
  await expect(detail.title).toHaveText(uiTitle);
}

test('la misma celda editada en el Roadmap y en la UI levanta un conflicto que se resuelve con la versión de la app', async ({
  as,
}) => {
  const admin = await as('admin');
  const shell = new ProjectShell(admin);
  const conflicts = new ConflictsPage(admin);
  const suffix = uniqueSuffix();
  const docTitle = `Blog migration (doc) ${suffix}`;
  const uiTitle = `Blog migration (app) ${suffix}`;

  const pm = await as('pm');
  const pmBell = new Notifications(pm);
  await test.step('Dado Website Relaunch sincronizado y la PM con el panel abierto', async () => {
    await shell.goto(WEBSITE.id);
    await shell.syncNow();
    await pm.goto('/dashboard');
    await expect(pmBell.bell).toBeVisible();
    expect(await pmBell.unread()).toBe(0);
  });
  await test.step('Cuando WR-4 cambia de título en el Roadmap y, distinto, en la UI', async () => {
    await editBothSides(admin, 'WR-4', docTitle, uiTitle);
    expect(readDoc(DEMO_DOCS.website, 'Roadmap.md')).toContain(`| WR-4 | ${docTitle} |`);
  });
  await test.step('Y el OWNER sincroniza', async () => {
    await shell.goto(WEBSITE.id);
    await shell.syncNow();
  });
  await test.step('Entonces aparece un conflicto "Edición simultánea" con el título de cada lado', async () => {
    await conflicts.goto(WEBSITE.id);
    const card = conflicts.card('Edición simultánea', uiTitle);
    await expect(card).toBeVisible();
    const row = conflicts.diffRow(card, 'Resultado (título)');
    await expect(row).toContainText(uiTitle);
    await expect(row).toContainText(docTitle);
  });
  await test.step('Y la PM recibe el aviso en la campana sin recargar (push por WebSocket)', async () => {
    // The badge appears without a reload; it may count more than this one notice.
    await expect(pmBell.bell).toHaveText(/Notificaciones\s*[1-9]/);
    await pmBell.open();
    await expect(pmBell.item(/La sincronización encontró 1 conflicto/)).toBeVisible();
  });
  await test.step('Y Mis proyectos cuenta un conflicto abierto en Website Relaunch', async () => {
    const projects = new MyProjectsPage(pm);
    await projects.goto();
    await expect(await projects.cell(WEBSITE.name, 'Conflictos abiertos')).toHaveText('1');
  });
  await test.step('Cuando el OWNER conserva la versión de la app', async () => {
    await conflicts.goto(WEBSITE.id);
    await conflicts.resolve(
      conflicts.card('Edición simultánea', uiTitle),
      'Conservar versión de la app',
    );
    await expect(conflicts.empty).toBeVisible();
  });
  await test.step('Entonces el Roadmap pasa a tener el título de la app, y la tarea lo conserva', async () => {
    const roadmap = readDoc(DEMO_DOCS.website, 'Roadmap.md');
    expect(roadmap).toContain(`| WR-4 | ${uiTitle} |`);
    expect(roadmap).not.toContain(docTitle);
    const detail = new TaskDetailPage(admin);
    await detail.goto(WEBSITE.id, seededTaskId(WEBSITE.id, 'WR-4'));
    await expect(detail.title).toHaveText(uiTitle);
  });
});

test('el mismo conflicto, resuelto con la versión del documento, deja a la tarea con el valor del Roadmap', async ({
  as,
}) => {
  const admin = await as('admin');
  const shell = new ProjectShell(admin);
  const conflicts = new ConflictsPage(admin);
  const suffix = uniqueSuffix();
  const docTitle = `Launch checklist (doc) ${suffix}`;
  const uiTitle = `Launch checklist (app) ${suffix}`;

  await shell.goto(WEBSITE.id);
  await shell.syncNow();
  await editBothSides(admin, 'WR-6', docTitle, uiTitle);
  await shell.goto(WEBSITE.id);
  await shell.syncNow();

  await test.step('Cuando el OWNER conserva la versión del documento', async () => {
    await conflicts.goto(WEBSITE.id);
    const card = conflicts.card('Edición simultánea', docTitle);
    await expect(conflicts.diffRow(card, 'Resultado (título)')).toContainText(uiTitle);
    await conflicts.resolve(card, 'Conservar versión del documento');
  });
  await test.step('Entonces la tarea toma el título del Roadmap y el Roadmap no cambia', async () => {
    const detail = new TaskDetailPage(admin);
    await detail.goto(WEBSITE.id, seededTaskId(WEBSITE.id, 'WR-6'));
    await expect(detail.title).toHaveText(docTitle);
    expect(readDoc(DEMO_DOCS.website, 'Roadmap.md')).toContain(`| WR-6 | ${docTitle} |`);
  });
  await test.step('Y Resueltos lo muestra con la resolución elegida', async () => {
    await conflicts.goto(WEBSITE.id);
    await admin
      .getByRole('group', { name: 'Filtrar conflictos' })
      .getByRole('button', { name: 'Resueltos' })
      .click();
    await expect(
      conflicts.card('Edición simultánea', 'se conservó el valor del documento').first(),
    ).toBeVisible();
  });
});

test('quien no tiene conflict.resolve ve el conflicto pero no puede resolverlo', async ({ as }) => {
  const admin = await as('admin');
  const shell = new ProjectShell(admin);
  const suffix = uniqueSuffix();
  await shell.goto(WEBSITE.id);
  await shell.syncNow();
  await editBothSides(admin, 'WR-2', `Sitemap (doc) ${suffix}`, `Sitemap (app) ${suffix}`);
  await shell.goto(WEBSITE.id);
  await shell.syncNow();

  const dev = new ConflictsPage(await as('dev'));
  await dev.goto(WEBSITE.id);
  const card = dev.card('Edición simultánea', `Sitemap (app) ${suffix}`);
  await expect(card).toBeVisible();
  await expect(
    card.getByText(
      'Solo quien tenga permiso para resolver conflictos puede elegir una resolución.',
    ),
  ).toBeVisible();
  await expect(card.getByRole('button')).toHaveCount(0);
});
