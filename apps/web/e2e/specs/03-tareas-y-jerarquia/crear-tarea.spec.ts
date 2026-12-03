import { test, expect, resetBeforeAll, uniqueSuffix, useRole } from '../../fixtures/test';
import { isoDay } from '../../fixtures/docs';
import { KanbanPage, PROJECT_LEVEL } from '../../pages/kanban.page';
import { TaskDetailPage } from '../../pages/task-detail.page';
import { MOBILE, WEBSITE } from '../../personas/personas';

/**
 * Bloque 3 — Crear una tarea (BR-009: título y criterio de aceptación
 * obligatorios; BR-004: hay que decir de qué instancia superior depende, o
 * "Ninguna"). Las validaciones del formulario son del cliente y en español.
 */
resetBeforeAll();

test.describe('la PROJECT_MANAGER crea tareas', () => {
  useRole('pm');

  test('sin título, criterio ni instancia superior, el formulario dice qué falta y no crea nada', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(MOBILE.id);
    const before = await kanban.counter.textContent();

    await test.step('Cuando intenta crear una tarea vacía', async () => {
      await kanban.fillNewTask({});
      await kanban.taskForm.getByRole('button', { name: 'Crear tarea' }).click();
    });
    await test.step('Entonces ve un mensaje por cada dato obligatorio y el formulario sigue abierto', async () => {
      await expect(kanban.taskForm.getByText('Una tarea necesita un título.')).toBeVisible();
      await expect(kanban.taskForm.getByText('Indica cómo se aceptará esta tarea.')).toBeVisible();
      await expect(
        kanban.taskForm.getByText('Elige de qué depende esta tarea, o Ninguna.'),
      ).toBeVisible();
    });
    await test.step('Y al cancelar, el tablero tiene las mismas tareas', async () => {
      await kanban.taskForm.getByRole('button', { name: 'Cancelar' }).click();
      await expect(kanban.counter).toHaveText(before!);
    });
  });

  test('con las fechas fuera de orden, el formulario lo explica y no crea la tarea', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    const title = `Fechas al revés ${uniqueSuffix()}`;
    await kanban.goto(MOBILE.id);
    await kanban.fillNewTask({
      title,
      acceptance: 'No debería crearse',
      parent: PROJECT_LEVEL,
      startDate: isoDay(10),
      dueDate: isoDay(2),
    });
    await expect(kanban.taskForm.getByRole('alert')).toHaveText(
      'La fecha estimada y la de vencimiento no pueden ser anteriores a la fecha de inicio.',
    );
    await kanban.taskForm.getByRole('button', { name: 'Crear tarea' }).click();
    await expect(kanban.taskForm).toBeVisible();
    await kanban.taskForm.getByRole('button', { name: 'Cancelar' }).click();
    await expect(kanban.card(title)).toHaveCount(0);
  });

  test('una tarea completa queda con su prioridad, sus fechas y su épica', async ({ page }) => {
    const kanban = new KanbanPage(page);
    const detail = new TaskDetailPage(page);
    const title = `Refresh token rotation ${uniqueSuffix()}`;

    await test.step('Cuando crea una tarea de la épica Auth Module, prioridad Alta, con fechas en orden', async () => {
      await kanban.goto(MOBILE.id);
      await kanban.createTask({
        title,
        acceptance: 'El token se rota en cada refresh',
        parent: 'Auth Module',
        priority: 'Alta',
        startDate: isoDay(1),
        estimatedDate: isoDay(5),
        dueDate: isoDay(10),
      });
    });
    await test.step('Entonces la tarjeta queda en PENDIENTE con la prioridad y la ubicación', async () => {
      const card = kanban.cardIn('PENDIENTE', title);
      await expect(card).toContainText('Alta');
      await expect(card).toContainText('Development › Auth Module');
      await expect(card).toContainText('Sin asignar');
    });
    await test.step('Y su detalle muestra criterio, prioridad, ubicación y fechas', async () => {
      await kanban.openCard(title);
      await expect(detail.title).toHaveText(title);
      await expect(detail.detail('Criterio de aceptación')).toHaveText(
        'El token se rota en cada refresh',
      );
      await expect(detail.detail('Prioridad')).toHaveText('Alta');
      await expect(detail.detail('Ubicación')).toContainText('Épica: Auth Module');
      for (const term of ['Fecha de inicio', 'Fecha estimada', 'Fecha de vencimiento']) {
        await expect(detail.detail(term)).not.toHaveText('—');
      }
    });
  });

  test('el criterio de aceptación se puede cambiar pero no vaciar (BR-009)', async ({ page }) => {
    const kanban = new KanbanPage(page);
    const detail = new TaskDetailPage(page);
    const title = `Criterio fijo ${uniqueSuffix()}`;
    await kanban.goto(MOBILE.id);
    await kanban.createTask({ title, acceptance: 'Primer criterio' });
    await kanban.openCard(title);

    await page.getByRole('button', { name: 'Editar tarea' }).click();
    await detail.form.getByLabel('Criterio de aceptación').fill('');
    await detail.form.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(detail.form.getByText('Indica cómo se aceptará esta tarea.')).toBeVisible();
    await detail.form.getByLabel('Criterio de aceptación').fill('Segundo criterio');
    await detail.form.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(detail.form).toHaveCount(0);
    await expect(detail.detail('Criterio de aceptación')).toHaveText('Segundo criterio');
  });
});

test.describe('el DEVELOPER crea tareas', () => {
  useRole('dev');

  test('un DEVELOPER crea una tarea a nivel de proyecto', async ({ page }) => {
    const kanban = new KanbanPage(page);
    const title = `Tarea del dev ${uniqueSuffix()}`;
    await kanban.goto(WEBSITE.id);
    await kanban.createTask({ title, acceptance: 'Revisada por el equipo' });
    await expect(kanban.cardIn('PENDIENTE', title)).toBeVisible();
  });
});
