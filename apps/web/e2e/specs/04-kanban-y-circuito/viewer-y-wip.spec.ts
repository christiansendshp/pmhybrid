import { test, expect, expectBug, resetBeforeAll, useRole } from '../../fixtures/test';
import { sendsTransition } from '../../fixtures/drag';
import { KanbanPage } from '../../pages/kanban.page';
import { ProjectSettingsPage } from '../../pages/project-settings.page';
import { ProjectShell } from '../../pages/project-shell.page';
import { ReviewPage } from '../../pages/review.page';
import { TaskDetailPage, seededTaskId } from '../../pages/task-detail.page';
import { MOBILE } from '../../personas/personas';

/**
 * Bloque 4 — Un VIEWER ve todo y no tiene ninguna acción disponible; y el
 * tablero informa cuando una columna pasa su límite WIP.
 */
resetBeforeAll();

test.describe('VIEWER (Valeria Lectora)', () => {
  useRole('viewer');

  test('ve tablero, revisión, detalle y configuración sin los controles que piden permisos', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    await test.step('Tablero: ve las tarjetas y no "Nueva tarea"', async () => {
      await kanban.goto(MOBILE.id);
      await expect(kanban.cardIn('QA', 'MA-3')).toBeVisible();
      await expect(kanban.newTaskButton).toHaveCount(0);
    });
    await test.step('En revisión: ve MA-3 sin Aprobar ni Rechazar', async () => {
      const review = new ReviewPage(page);
      await review.goto(MOBILE.id);
      await expect(review.item('Implement payments')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Aprobar' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Rechazar' })).toHaveCount(0);
    });
    await test.step('Detalle: sin editar, quitar, subtareas ni dependencias', async () => {
      const detail = new TaskDetailPage(page);
      await detail.goto(MOBILE.id, seededTaskId(MOBILE.id, 'MA-3'));
      for (const name of [
        'Editar tarea',
        'Quitar tarea',
        'Agregar subtarea',
        'Agregar dependencia',
      ]) {
        await expect(page.getByRole('button', { name })).toHaveCount(0);
      }
    });
    await test.step('Configuración: solo lectura', async () => {
      const settings = new ProjectSettingsPage(page);
      await settings.goto(MOBILE.id);
      await expect(settings.readOnlyNotice).toBeVisible();
      await expect(settings.saveButton).toHaveCount(0);
    });
  });

  test('el detalle no le ofrece pasos de estado ni asignación', async ({ page }) => {
    const detail = new TaskDetailPage(page);
    await detail.goto(MOBILE.id, seededTaskId(MOBILE.id, 'MA-3'));
    await expect(detail.statusLine()).toContainText('Estado: QA');
    await expect(detail.transitionButton('TERMINADA')).toHaveCount(0, { timeout: 2_000 });
    await expect(detail.transitionButton('EN DESARROLLO')).toHaveCount(0, { timeout: 2_000 });
    await expect(detail.assigneeSelect).toHaveCount(0, { timeout: 2_000 });
  });

  test('las tarjetas no se pueden arrastrar', async ({ page }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(MOBILE.id);
    await expect(kanban.cardIn('EN_DESARROLLO', 'MA-2')).toBeVisible();
    const sent = await sendsTransition(page, () => kanban.drag('MA-2', 'EN_DESARROLLO', 'QA'));
    expect(sent).toBe(false);
    await expect(kanban.cardIn('EN_DESARROLLO', 'MA-2')).toBeVisible();
  });

  test('no puede sincronizar el proyecto [SUPUESTO A-05]', async ({ page }) => {
    const shell = new ProjectShell(page);
    await shell.goto(MOBILE.id);
    await expect(shell.members).toBeVisible();
    await expectBug('BUG-26', 'un VIEWER puede correr "Sincronizar ahora"', async () => {
      await expect(page.getByRole('button', { name: 'Sincronizar ahora' })).toHaveCount(0, {
        timeout: 2_000,
      });
    });
  });
});

test.describe('límite WIP', () => {
  useRole('admin');

  test('pasar el límite de QA al soltar una tarjeta: el tablero lo informa y no impide el movimiento', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    await test.step('Dado un límite de 1 en QA en Mobile App, que ya tiene MA-3 en QA', async () => {
      const settings = new ProjectSettingsPage(page);
      await settings.goto(MOBILE.id);
      await settings.fill('En QA', '1');
      await settings.save();
      await kanban.goto(MOBILE.id);
      await expect(kanban.columnTitle('QA')).toHaveText('QA 1/1');
    });
    await test.step('Cuando el OWNER suelta MA-2 en QA', async () => {
      await kanban.drag('MA-2', 'EN_DESARROLLO', 'QA');
    });
    await test.step('Entonces la tarjeta queda en QA y el tablero avisa que se pasó del límite', async () => {
      await expect(kanban.cardIn('QA', 'MA-2')).toBeVisible();
      await expect(kanban.columnTitle('QA')).toContainText('2/1');
      await expect(kanban.columnTitle('QA')).toContainText('excedido');
      await expect(kanban.wipNotice).toHaveText(
        'QA queda en 2/1: excedido. El límite avisa, no impide mover tareas.',
      );
    });
  });
});
