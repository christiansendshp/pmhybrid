import { test, expect, resetBeforeAll, uniqueSuffix, useRole } from '../../fixtures/test';
import { isoDay } from '../../fixtures/docs';
import { KanbanPage, STATUS_LABEL, type Status } from '../../pages/kanban.page';
import { MyProjectsPage } from '../../pages/my-projects.page';
import { MOBILE, WEBSITE } from '../../personas/personas';

/**
 * Bloque 2 — "Mis proyectos": las cifras de cada fila deben coincidir con lo
 * que hay en el proyecto. Tareas activas = ASIGNADA + EN DESARROLLO + QA;
 * Agentes activos = agentes activos con alguna tarea activa; Vencidas = no
 * terminadas con fecha de vencimiento pasada (definiciones de
 * apps/api/src/modules/projects/projects.service.ts).
 */
resetBeforeAll();

/** The count a board column's heading shows ("EN DESARROLLO 2", or "2/1 excedido" with a limit). */
async function columnCount(kanban: KanbanPage, status: Status): Promise<number> {
  const text = (await kanban.columnTitle(status).textContent()) ?? '';
  const match = text.replace(STATUS_LABEL[status], '').match(/(\d+)/);
  return match ? Number(match[1]) : 0;
}

test.describe('cifras sembradas', () => {
  useRole('admin');

  test('cada proyecto muestra estado, tareas activas, vencidas, agentes y conflictos de lo que contiene', async ({
    page,
  }) => {
    const projects = new MyProjectsPage(page);
    await projects.goto();
    const expected = [
      { project: WEBSITE.name, active: '3', overdue: '0', agents: '1', conflicts: '0' },
      { project: MOBILE.name, active: '2', overdue: '0', agents: '2', conflicts: '0' },
    ];
    for (const row of expected) {
      await test.step(`${row.project}: activo, ${row.active} activas, ${row.agents} agente(s), sin vencidas ni conflictos`, async () => {
        await expect(await projects.cell(row.project, 'Estado')).toHaveText('Activo');
        await expect(await projects.cell(row.project, 'Tareas activas')).toHaveText(row.active);
        await expect(await projects.cell(row.project, 'Vencidas')).toHaveText(row.overdue);
        await expect(await projects.cell(row.project, 'Agentes activos')).toHaveText(row.agents);
        await expect(await projects.cell(row.project, 'Conflictos abiertos')).toHaveText(
          row.conflicts,
        );
      });
    }
  });

  test('las tareas activas y el progreso coinciden con el tablero y con la página Progreso', async ({
    page,
  }) => {
    const projects = new MyProjectsPage(page);
    await projects.goto();
    const shownActive = Number(
      await (await projects.cell(WEBSITE.name, 'Tareas activas')).textContent(),
    );
    const shownProgress = (
      (await (await projects.cell(WEBSITE.name, 'Progreso')).textContent()) ?? ''
    ).replace(/\s/g, '');

    await test.step('Las activas son las tarjetas en ASIGNADA, EN DESARROLLO y QA del tablero', async () => {
      const kanban = new KanbanPage(page);
      await kanban.goto(WEBSITE.id);
      const onBoard =
        (await columnCount(kanban, 'ASIGNADA')) +
        (await columnCount(kanban, 'EN_DESARROLLO')) +
        (await columnCount(kanban, 'QA'));
      expect(onBoard).toBe(shownActive);
    });
    await test.step('El progreso es el de la barra "Progreso del proyecto"', async () => {
      await page.goto(`/projects/${WEBSITE.id}/progress`);
      const bar = page.getByRole('progressbar', { name: 'Progreso del proyecto' });
      await expect(bar).toBeVisible();
      const value = await bar.getAttribute('aria-valuenow');
      expect(shownProgress).toBe(`${value}%`);
    });
  });
});

test.describe('cifras que cambian', () => {
  useRole('pm');

  test('una tarea con vencimiento pasado suma una vencida en Mis proyectos', async ({ page }) => {
    const projects = new MyProjectsPage(page);
    const title = `Vence ayer ${uniqueSuffix()}`;
    await test.step('Dado que Mobile App no tiene tareas vencidas', async () => {
      await projects.goto();
      await expect(await projects.cell(MOBILE.name, 'Vencidas')).toHaveText('0');
    });
    await test.step('Cuando la PM crea una tarea que vencía ayer', async () => {
      const kanban = new KanbanPage(page);
      await kanban.goto(MOBILE.id);
      await kanban.createTask({ title, dueDate: isoDay(-1) });
      await expect(kanban.card(title)).toContainText('Vencida');
    });
    await test.step('Entonces Mis proyectos muestra 1 vencida, y las activas no cambian (está PENDIENTE)', async () => {
      await projects.goto();
      await expect(await projects.cell(MOBILE.name, 'Vencidas')).toHaveText('1');
      await expect(await projects.cell(MOBILE.name, 'Tareas activas')).toHaveText('2');
    });
  });
});
