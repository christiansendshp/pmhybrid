import { test, expect, resetBeforeAll, uniqueSuffix, useRole } from '../../fixtures/test';
import { sendsTransition } from '../../fixtures/drag';
import { createAndAssign } from '../../fixtures/flows';
import { KanbanPage } from '../../pages/kanban.page';
import { MOBILE, PERSONAS, WEBSITE } from '../../personas/personas';

/**
 * Bloque 4 — Arrastrar tarjetas. Solo EN DESARROLLO, QA y TERMINADA son
 * destinos, y solo para los pasos legales de la política (mapa funcional §4).
 */
resetBeforeAll();

test.describe('el DEVELOPER arrastra', () => {
  useRole('dev');

  test('una tarjeta ASIGNADA se suelta en EN DESARROLLO y queda ahí', async ({ page }) => {
    const kanban = new KanbanPage(page);
    const title = `Drag legal ${uniqueSuffix()}`;
    await test.step('Dada una tarea asignada al desarrollador', async () => {
      await createAndAssign(page, MOBILE.id, title, PERSONAS.dev.displayName);
      await kanban.goto(MOBILE.id);
      await expect(kanban.cardIn('ASIGNADA', title)).toBeVisible();
    });
    await test.step('Cuando la arrastra a EN DESARROLLO', async () => {
      await kanban.move(title, 'ASIGNADA', 'EN_DESARROLLO');
    });
    await test.step('Entonces queda en EN DESARROLLO, con la asignación fija, también al recargar', async () => {
      await expect(kanban.cardIn('EN_DESARROLLO', title)).toBeVisible();
      await page.reload();
      await expect(kanban.cardIn('EN_DESARROLLO', title)).toContainText('Asignación fija');
      await expect(kanban.boardAlert).toHaveCount(0);
    });
  });

  test('un paso legal sin permiso (reabrir una TERMINADA) no se manda: la tarjeta vuelve y el tablero dice qué permiso falta', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(WEBSITE.id);
    const sent = await sendsTransition(page, () =>
      kanban.drag('WR-1', 'TERMINADA', 'EN_DESARROLLO'),
    );
    expect(sent).toBe(false);
    await expect(kanban.boardAlert).toBeVisible();
    await expect(kanban.boardAlert).toContainText('task.reopen');
    await expect(kanban.cardIn('TERMINADA', 'WR-1')).toBeVisible();
    await expect(kanban.cardIn('EN_DESARROLLO', 'WR-1')).toHaveCount(0);
  });
});

test.describe('un drop ilegal', () => {
  useRole('admin');

  // PENDIENTE → EN DESARROLLO: entre las dos columnas solo está ASIGNADA, que nunca es destino,
  // así que el arrastre no pasa por ninguna columna legal en el camino (EN DESARROLLO → TERMINADA
  // cruza QA, que sí acepta la tarjeta, y CDK la deja ahí).
  test('una tarjeta PENDIENTE soltada en EN DESARROLLO vuelve a su columna sin mover la tarea', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(MOBILE.id);
    const sent = await sendsTransition(page, () =>
      kanban.drag('MA-4', 'PENDIENTE', 'EN_DESARROLLO'),
    );
    expect(sent).toBe(false);
    await expect(kanban.cardIn('PENDIENTE', 'MA-4')).toBeVisible();
    await expect(kanban.cardIn('EN_DESARROLLO', 'MA-4')).toHaveCount(0);
    await page.reload();
    await expect(kanban.cardIn('PENDIENTE', 'MA-4')).toBeVisible();
  });

  test('el tablero explica por qué la tarjeta volvió', async ({ page }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(MOBILE.id);
    await kanban.drag('MA-4', 'PENDIENTE', 'EN_DESARROLLO');
    await expect(kanban.cardIn('PENDIENTE', 'MA-4')).toBeVisible();
    // The board's own message spots: the notice under the toolbar or its alert.
    await expect(kanban.wipNotice.or(kanban.boardAlert)).toContainText(
      /asign|no se puede|no puede/i,
      { timeout: 3_000 },
    );
  });

  // The other half of BUG-24: CDK left the card in the first legal column it crossed.
  test('una tarjeta EN DESARROLLO soltada en TERMINADA no se queda en QA, que cruzó en el camino', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(MOBILE.id);
    const sent = await sendsTransition(page, () =>
      kanban.drag('MA-2', 'EN_DESARROLLO', 'TERMINADA'),
    );
    expect(sent).toBe(false);
    await expect(kanban.cardIn('EN_DESARROLLO', 'MA-2')).toBeVisible();
    await expect(kanban.cardIn('QA', 'MA-2')).toHaveCount(0);
    await expect(kanban.boardAlert).toContainText(
      'MA-2 no puede pasar de EN DESARROLLO a TERMINADA: desde EN DESARROLLO solo puede ir a QA.',
    );
  });
});
