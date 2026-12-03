import { test, expect, resetBeforeAll, uniqueSuffix, useRole } from '../../fixtures/test';
import { KanbanPage } from '../../pages/kanban.page';
import { TaskDetailPage } from '../../pages/task-detail.page';
import { MOBILE } from '../../personas/personas';
import type { Page } from '@playwright/test';

/**
 * Bloque 3 — Dependencias entre tareas: se declaran desde el detalle de la
 * tarea (`task.write`), marcan la tarjeta como bloqueada mientras la otra está
 * abierta, aparecen en la vista Dependencias, y un ciclo se rechaza.
 */
resetBeforeAll();
useRole('pm');

async function twoTasks(page: Page) {
  const suffix = uniqueSuffix();
  const first = `Schema migration ${suffix}`;
  const second = `Backfill data ${suffix}`;
  const kanban = new KanbanPage(page);
  await kanban.goto(MOBILE.id);
  await kanban.createTask({ title: first, acceptance: 'La migración corre sin errores' });
  await kanban.createTask({ title: second, acceptance: 'Los datos viejos quedan migrados' });
  return { kanban, first, second };
}

test('declarar una dependencia bloquea la tarjeta en el tablero y aparece en Dependencias', async ({
  page,
}) => {
  const { kanban, first, second } = await twoTasks(page);
  const detail = new TaskDetailPage(page);

  await test.step(`Cuando la PM declara que "${second}" depende de "${first}"`, async () => {
    await kanban.openCard(second);
    await detail.addDependency(first);
    await expect(detail.dependencies.getByText(first)).toBeVisible();
    await expect(
      detail.dependencies.getByRole('button', { name: `Quitar la dependencia de ${first}` }),
    ).toBeVisible();
  });
  await test.step('Entonces su tarjeta dice que depende de una tarea abierta', async () => {
    await kanban.goto(MOBILE.id);
    await expect(kanban.card(second)).toContainText(/Depende de 1\s*·\s*1 abierta/);
    await expect(kanban.card(first)).not.toContainText('Depende de');
  });
  await test.step('Y el filtro "Solo bloqueadas" la incluye y deja afuera a la otra', async () => {
    await page.getByRole('checkbox', { name: 'Solo bloqueadas' }).check();
    await expect(kanban.card(second)).toBeVisible();
    await expect(kanban.card(first)).toHaveCount(0);
  });
  await test.step('Y la vista Dependencias muestra que espera a la otra', async () => {
    await kanban.goto(MOBILE.id, 'dependencies');
    const waits = page.getByRole('region', { name: 'Qué espera a qué' });
    const entry = waits.getByRole('listitem').filter({ hasText: second }).first();
    await expect(entry).toContainText('Espera a:');
    await expect(entry).toContainText(first);
  });
});

test('una dependencia en círculo se rechaza y no se guarda', async ({ page }) => {
  const { kanban, first, second } = await twoTasks(page);
  const detail = new TaskDetailPage(page);
  await kanban.openCard(second);
  await detail.addDependency(first);
  await expect(detail.dependencies.getByText(first)).toBeVisible();

  await test.step(`Cuando intenta que "${first}" dependa de "${second}"`, async () => {
    await kanban.goto(MOBILE.id);
    await kanban.openCard(first);
    await detail.addDependency(second);
  });
  await test.step('Entonces ve el rechazo y la dependencia no queda', async () => {
    await expect(detail.actionError).toBeVisible();
    await expect(detail.actionError).toContainText(/cycle|ciclo|círculo/i);
    await page.reload();
    await expect(detail.title).toHaveText(first);
    await expect(
      detail.dependencies.getByRole('button', { name: `Quitar la dependencia de ${second}` }),
    ).toHaveCount(0);
  });
});

test('el rechazo de un ciclo se explica en español, como el resto de la UI', async ({ page }) => {
  const { kanban, first, second } = await twoTasks(page);
  const detail = new TaskDetailPage(page);
  await kanban.openCard(second);
  await detail.addDependency(first);
  await kanban.goto(MOBILE.id);
  await kanban.openCard(first);
  await detail.addDependency(second);
  await expect(detail.actionError).toBeVisible();
  await expect(detail.actionError).toContainText(/ciclo|círculo|circular/i, { timeout: 2_000 });
});
