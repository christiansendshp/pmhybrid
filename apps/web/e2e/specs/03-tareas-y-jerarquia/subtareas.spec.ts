import { test, expect, resetBeforeAll, uniqueSuffix, useRole } from '../../fixtures/test';
import { KanbanPage } from '../../pages/kanban.page';
import { TaskDetailPage } from '../../pages/task-detail.page';
import { MOBILE } from '../../personas/personas';

/**
 * Bloque 3 — Subtareas (BR-005): en cuanto una tarea tiene subtareas, su
 * progreso deja de cargarse a mano y se deriva de ellas (Mobile App calcula
 * con "Promedio de peso igual").
 */
resetBeforeAll();
useRole('pm');

test('el progreso del padre pasa a solo lectura con la primera subtarea y se recalcula con cada cambio', async ({
  page,
}) => {
  const kanban = new KanbanPage(page);
  const detail = new TaskDetailPage(page);
  const suffix = uniqueSuffix();
  const parent = `Checkout flow ${suffix}`;
  const first = `Card form ${suffix}`;
  const second = `Receipt email ${suffix}`;

  await test.step('Dada una tarea con progreso cargado a mano (30 %)', async () => {
    await kanban.goto(MOBILE.id);
    await kanban.createTask({ title: parent, acceptance: 'El pago se completa de punta a punta' });
    await kanban.openCard(parent);
    await detail.edit(async (form) => {
      await form.getByLabel('Progreso %').fill('30');
    });
    await expect(detail.detail('Progreso')).toHaveText('30%');
    expect(await detail.progress()).toBe(30);
  });
  await test.step('Cuando le agrega una subtarea al 40 %, el progreso pasa a "Derivado de las subtareas" y vale 40', async () => {
    await detail.addSubtask({ title: first, acceptance: 'Valida la tarjeta', progress: 40 });
    await expect(detail.detail('Progreso')).toHaveText('Derivado de las subtareas');
    await expect.poll(() => detail.progress()).toBe(40);
  });
  await test.step('Y el campo Progreso % del padre queda deshabilitado', async () => {
    await page.getByRole('button', { name: 'Editar tarea' }).click();
    await expect(detail.form.getByLabel('Progreso %')).toBeDisabled();
    await expect(detail.form.getByText('Derivado de las subtareas')).toBeVisible();
    await detail.form.getByRole('button', { name: 'Cancelar' }).click();
  });
  await test.step('Cuando agrega otra subtarea al 80 %, el padre pasa a 60', async () => {
    await detail.addSubtask({ title: second, acceptance: 'Llega el recibo', progress: 80 });
    await expect.poll(() => detail.progress()).toBe(60);
  });
  await test.step('Cuando la segunda baja a 20 %, el padre se recalcula a 30', async () => {
    await detail.subtasks.getByRole('link', { name: second }).click();
    await expect(detail.title).toHaveText(second);
    await detail.edit(async (form) => {
      await form.getByLabel('Progreso %').fill('20');
    });
    await page
      .getByRole('navigation', { name: 'Ruta de navegación' })
      .getByRole('link', { name: parent })
      .click();
    await expect(detail.title).toHaveText(parent);
    await expect.poll(() => detail.progress()).toBe(30);
  });
  await test.step('Y la página Progreso muestra el mismo valor para la tarea padre', async () => {
    await page.goto(`/projects/${MOBILE.id}/progress`);
    await expect(page.getByRole('progressbar', { name: `Progreso de ${parent}` })).toHaveAttribute(
      'aria-valuenow',
      '30',
    );
  });
});
