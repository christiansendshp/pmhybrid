import { test, expect, resetBeforeAll } from '../../fixtures/test';
import { KanbanPage } from '../../pages/kanban.page';
import { ProjectSettingsPage } from '../../pages/project-settings.page';
import { ProjectShell } from '../../pages/project-shell.page';
import { ReviewPage } from '../../pages/review.page';
import { TaskDetailPage, seededTaskId } from '../../pages/task-detail.page';
import { MOBILE, WEBSITE } from '../../personas/personas';
import type { RoleKey } from '../../personas/personas';

/**
 * Bloque 7 — "Visibilidad por rol": el mismo proyecto (Mobile App) recorrido
 * por cada rol, y Website Relaunch por alguien que no es miembro. Cada fila de
 * la tabla dice lo que ese rol debe ver (mapa funcional §3).
 */
resetBeforeAll();

const ROLES: { role: RoleKey; label: string; write: boolean; approve: boolean; remove: boolean }[] =
  [
    { role: 'viewer', label: 'VIEWER', write: false, approve: false, remove: false },
    { role: 'qa', label: 'QA', write: true, approve: true, remove: false },
    { role: 'dev', label: 'DEVELOPER', write: true, approve: false, remove: false },
    { role: 'pm', label: 'PROJECT_MANAGER', write: true, approve: true, remove: true },
  ];

for (const r of ROLES) {
  test(`${r.label} recorre Mobile App y ve las acciones de su rol, y solo esas`, async ({ as }) => {
    const page = await as(r.role);
    const count = (yes: boolean) => (yes ? 1 : 0);

    // One page load, then the project's own links, as a person moves around: every reload asks
    // GET /projects/:id again, and four roles reloading eight pages each in a few seconds hit the
    // API's limit of 100 a minute for that route (counted for every project and every person).
    const board = new KanbanPage(page);
    const shell = new ProjectShell(page);
    await test.step(`Tablero: "Nueva tarea" ${r.write ? 'sí' : 'no'}`, async () => {
      await board.goto(MOBILE.id);
      await expect(board.cardIn('QA', 'MA-3')).toBeVisible();
      await expect(board.newTaskButton).toHaveCount(count(r.write));
    });
    await test.step(`En revisión: "Aprobar" ${r.approve ? 'sí' : 'no'}`, async () => {
      const review = new ReviewPage(page);
      await board.view('En revisión').click();
      await expect(review.item('Implement payments')).toBeVisible();
      await expect(
        review.item('Implement payments').getByRole('button', { name: 'Aprobar' }),
      ).toHaveCount(count(r.approve));
    });
    await test.step(`Detalle de MA-1: "Editar tarea" ${r.write ? 'sí' : 'no'}, "Quitar tarea" ${r.remove ? 'sí' : 'no'}`, async () => {
      await board.view('Tablero').click();
      const loaded = Promise.all([
        page.waitForResponse((res) => res.url().includes('/roles/my-permissions')),
        page.waitForResponse((res) => res.url().includes('/reviewers')),
      ]);
      await board.openCard('MA-1');
      await loaded;
      await expect(new TaskDetailPage(page).title).toHaveText('Define API contracts');
      await expect(page.getByRole('button', { name: 'Editar tarea' })).toHaveCount(count(r.write));
      await expect(page.getByRole('button', { name: 'Quitar tarea' })).toHaveCount(count(r.remove));
    });
    await test.step('Configuración: solo lectura (ninguno de estos roles tiene project.update)', async () => {
      await shell.tab('Configuración').click();
      await expect(new ProjectSettingsPage(page).readOnlyNotice).toBeVisible();
    });
    await test.step('Progreso, Riesgos, Informe y Auditoría se pueden leer', async () => {
      for (const [tab, heading] of [
        ['Progreso', 'Fases y progreso'],
        ['Riesgos', 'Riesgos'],
        ['Informe', 'Informe'],
        ['Auditoría', 'Auditoría'],
      ]) {
        await shell.tab(tab).click();
        await expect(page.getByRole('heading', { name: heading, level: 2 })).toBeVisible();
      }
    });
  });
}

test('un miembro de otro proyecto no ve Website Relaunch en ninguna parte', async ({ as }) => {
  const page = await as('outsider');
  await test.step('Mis proyectos lista solo Mobile App', async () => {
    await page.goto('/projects');
    const table = page.getByRole('table', { name: 'Mis proyectos' });
    await expect(table.getByRole('link', { name: MOBILE.name })).toBeVisible();
    await expect(table.getByRole('link', { name: WEBSITE.name })).toHaveCount(0);
  });
  await test.step('El Panel cuenta un solo proyecto activo y sus 5 tareas', async () => {
    await page.goto('/dashboard');
    const summary = page.getByRole('region', { name: 'Resumen' });
    await expect(summary).toContainText('1proyectos activos');
    await expect(summary).toContainText('5tareas totales');
  });
  await test.step('Carga de trabajo no ofrece Website Relaunch como filtro ni muestra sus tareas', async () => {
    await page.goto('/workload');
    const table = page.getByRole('table', { name: 'Carga de trabajo' });
    await expect(table.getByRole('row').filter({ hasText: 'Implement auth flow' })).toBeVisible();
    await expect(table.getByRole('row').filter({ hasText: 'Build design system' })).toHaveCount(0);
    await page
      .locator('mat-form-field')
      .filter({ has: page.getByRole('combobox', { name: 'Proyecto', exact: true }) })
      .click();
    await expect(page.getByRole('option', { name: MOBILE.name })).toBeVisible();
    await expect(page.getByRole('option', { name: WEBSITE.name })).toHaveCount(0);
    await page.keyboard.press('Escape');
  });
  await test.step('Abrir su tablero o una de sus tareas por dirección lo devuelve a Mis proyectos', async () => {
    for (const path of [
      `/projects/${WEBSITE.id}/kanban`,
      `/projects/${WEBSITE.id}/tasks/${seededTaskId(WEBSITE.id, 'WR-3')}`,
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/projects$/);
    }
  });
});
