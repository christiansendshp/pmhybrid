import { test, expect, resetBeforeAll, uniqueSuffix, useRole } from '../../fixtures/test';
import { KanbanPage } from '../../pages/kanban.page';
import { TaskDetailPage, seededTaskId } from '../../pages/task-detail.page';
import { MOBILE, PERSONAS, WEBSITE } from '../../personas/personas';

/**
 * Bloque 3 — Quitar una tarea (BR-010: `task.delete`, borrado lógico) y
 * comentarios. Una tarea con subtareas no se puede quitar hasta moverlas.
 */
resetBeforeAll();

test.describe('la PROJECT_MANAGER quita tareas', () => {
  useRole('pm');

  test('quitar una tarea con subtareas está bloqueado y explica por qué', async ({ page }) => {
    const detail = new TaskDetailPage(page);
    await detail.goto(WEBSITE.id, seededTaskId(WEBSITE.id, 'WR-3'));
    await expect(detail.subtasks.getByRole('link')).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Quitar tarea' })).toBeDisabled();
    await expect(
      page.getByText('Quita o mueve sus subtareas antes de quitar esta tarea.'),
    ).toBeVisible();
  });

  test('quitar una tarea sin subtareas la saca del tablero, y su dirección ya no la muestra', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    const detail = new TaskDetailPage(page);
    const title = `Tarea descartada ${uniqueSuffix()}`;
    await kanban.goto(MOBILE.id);
    await kanban.createTask({ title, acceptance: 'No se va a hacer' });
    const taskId = await kanban.openCard(title);

    await test.step('Cuando la quita y confirma', async () => {
      await page.getByRole('button', { name: 'Quitar tarea' }).click();
      await expect(page.getByText('¿Quitarla del tablero y del Roadmap?')).toBeVisible();
      await page.getByRole('button', { name: 'Quitar tarea' }).last().click();
    });
    await test.step('Entonces vuelve al tablero y la tarjeta ya no está', async () => {
      await page.waitForURL(/\/kanban/);
      await expect(kanban.board).toBeVisible();
      await expect(kanban.card(title)).toHaveCount(0);
    });
    await test.step('Y abrir su dirección dice que se quitó del proyecto', async () => {
      await detail.page.goto(`/projects/${MOBILE.id}/tasks/${taskId}`);
      await expect(page.getByText('Esta tarea no existe o se quitó del proyecto.')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Volver al tablero' })).toBeVisible();
    });
  });

  test('"Conservar" cancela la confirmación y la tarea sigue', async ({ page }) => {
    const kanban = new KanbanPage(page);
    const title = `Tarea conservada ${uniqueSuffix()}`;
    await kanban.goto(MOBILE.id);
    await kanban.createTask({ title, acceptance: 'Se queda' });
    await kanban.openCard(title);
    await page.getByRole('button', { name: 'Quitar tarea' }).click();
    await page.getByRole('button', { name: 'Conservar' }).click();
    await expect(page.getByText('¿Quitarla del tablero y del Roadmap?')).toHaveCount(0);
    await kanban.goto(MOBILE.id);
    await expect(kanban.card(title)).toBeVisible();
  });
});

test.describe('el DEVELOPER no quita tareas', () => {
  useRole('dev');

  test('un DEVELOPER puede editar una tarea pero no ve "Quitar tarea"', async ({ page }) => {
    const detail = new TaskDetailPage(page);
    await detail.goto(WEBSITE.id, seededTaskId(WEBSITE.id, 'WR-4'));
    await expect(page.getByRole('button', { name: 'Editar tarea' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Quitar tarea' })).toHaveCount(0);
  });
});

test('comentar una tarea: el comentario queda visible con su autor', async ({ as }) => {
  const text = `Queda lista para revisar ${uniqueSuffix()}`;
  const taskId = seededTaskId(WEBSITE.id, 'WR-4');
  await test.step('Cuando el DEVELOPER comenta la tarea', async () => {
    const detail = new TaskDetailPage(await as('dev'));
    await detail.goto(WEBSITE.id, taskId);
    await detail.addComment(text);
  });
  await test.step('Entonces la PM lo lee en la tarea, con quién lo escribió', async () => {
    const detail = new TaskDetailPage(await as('pm'));
    await detail.goto(WEBSITE.id, taskId);
    await expect(detail.comment(text)).toContainText(PERSONAS.dev.displayName);
  });
});

test('una VIEWER también comenta: la API solo pide ser miembro', async ({ as }) => {
  const text = `Pregunta de lectura ${uniqueSuffix()}`;
  const detail = new TaskDetailPage(await as('viewer'));
  await detail.goto(WEBSITE.id, seededTaskId(WEBSITE.id, 'WR-4'));

  await detail.addComment(text);

  await expect(detail.comment(text)).toContainText(PERSONAS.viewer.displayName);
});
