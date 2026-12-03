import { test, expect, resetBeforeAll, uniqueSuffix } from '../../fixtures/test';
import { createAndAssign, moveThrough, taskInQa } from '../../fixtures/flows';
import { KanbanPage } from '../../pages/kanban.page';
import { ReviewPage } from '../../pages/review.page';
import { TaskDetailPage, seededTaskId } from '../../pages/task-detail.page';
import { MOBILE, PERSONAS, WEBSITE } from '../../personas/personas';

/**
 * Bloque 4 — El circuito DEVELOPER → QA → PM sobre tareas que crea el propio
 * test en Mobile App (la PM, la QA y el desarrollador tienen allí sus roles).
 */
resetBeforeAll();

const DEV = PERSONAS.dev.displayName;
const QA = PERSONAS.qa.displayName;

test('el DEVELOPER asigna, pasa a EN DESARROLLO y envía a QA, y no ve Aprobar ni Rechazar', async ({
  as,
}) => {
  const dev = await as('dev');
  const kanban = new KanbanPage(dev);
  const detail = new TaskDetailPage(dev);
  const title = `Push notifications ${uniqueSuffix()}`;

  await test.step('Cuando crea una tarea y se la asigna, queda ASIGNADA a su nombre', async () => {
    await createAndAssign(dev, MOBILE.id, title, DEV);
  });
  await test.step('Cuando la arrastra a EN DESARROLLO en el tablero, queda ahí', async () => {
    await kanban.goto(MOBILE.id);
    await kanban.move(title, 'ASIGNADA', 'EN_DESARROLLO');
    await expect(kanban.cardIn('EN_DESARROLLO', title)).toBeVisible();
  });
  await test.step('Cuando la envía a QA desde su detalle, queda en QA', async () => {
    await kanban.openCard(title);
    await moveThrough(dev, 'QA');
    await expect(detail.history).toContainText(DEV);
  });
  await test.step('Entonces en En revisión la ve, pero sin Aprobar ni Rechazar', async () => {
    const review = new ReviewPage(dev);
    await review.goto(MOBILE.id);
    await expect(review.item(title)).toBeVisible();
    await expect(review.item(title).getByRole('button', { name: 'Aprobar' })).toHaveCount(0);
    await expect(review.item(title).getByRole('button', { name: 'Rechazar' })).toHaveCount(0);
  });
});

test('la QA aprueba desde En revisión y la tarea queda TERMINADA', async ({ as }) => {
  const title = `Offline cache ${uniqueSuffix()}`;
  await taskInQa(await as('dev'), MOBILE.id, title, DEV);

  const qa = await as('qa');
  const review = new ReviewPage(qa);
  await test.step('Cuando la QA aprueba la tarea en la cola', async () => {
    await review.goto(MOBILE.id);
    await expect(review.item(title)).toContainText(`Desarrollada por ${DEV}`);
    await review.approve(title);
  });
  await test.step('Entonces la tarjeta está en TERMINADA', async () => {
    await review.kanban.goto(MOBILE.id);
    await expect(review.kanban.cardIn('TERMINADA', title)).toBeVisible();
  });
});

test('la QA rechaza con un motivo obligatorio y el desarrollador ve el rechazo', async ({ as }) => {
  const title = `Dark mode ${uniqueSuffix()}`;
  const reason = `El contraste no llega a AA ${uniqueSuffix()}`;
  const devPage = await as('dev');
  await taskInQa(devPage, MOBILE.id, title, DEV);

  const qa = await as('qa');
  const review = new ReviewPage(qa);
  await review.goto(MOBILE.id);
  await test.step('Cuando rechaza sin motivo, se le pide el motivo', async () => {
    await review.openReject(title);
    await review
      .item(title)
      .getByRole('button', { name: 'Rechazar y devolver a desarrollo' })
      .click();
    await expect(review.alert).toHaveText('Escribe el motivo del rechazo.');
  });
  await test.step('Cuando rechaza con motivo, la tarea sale de la cola', async () => {
    await review.item(title).getByLabel('Motivo del rechazo (obligatorio)').fill(reason);
    await review
      .item(title)
      .getByRole('button', { name: 'Rechazar y devolver a desarrollo' })
      .click();
    await expect(review.item(title)).toHaveCount(0);
  });
  await test.step('Entonces el desarrollador la ve otra vez en EN DESARROLLO, con el motivo en el historial', async () => {
    const kanban = new KanbanPage(devPage);
    await kanban.goto(MOBILE.id);
    await expect(kanban.cardIn('EN_DESARROLLO', title)).toBeVisible();
    await kanban.openCard(title);
    const detail = new TaskDetailPage(devPage);
    await expect(detail.statusLine()).toContainText('Estado: EN DESARROLLO');
    await expect(detail.history).toContainText(reason);
    await expect(detail.history).toContainText(QA);
  });
});

test('la PM reasigna una tarea bloqueada en EN DESARROLLO; el DEVELOPER no puede', async ({
  as,
}) => {
  const ma2 = seededTaskId(MOBILE.id, 'MA-2');
  await test.step('Dado MA-2 en EN DESARROLLO, asignada fija a Demo Agent', async () => {
    const detail = new TaskDetailPage(await as('pm'));
    await detail.goto(MOBILE.id, ma2);
    await expect(detail.assignee).toContainText('Asignación fija');
    await expect(detail.assignee).toContainText('Demo Agent');
  });
  await test.step('El DEVELOPER no tiene "Asignar a" (le falta task.reassign.locked) y sigue en Demo Agent', async () => {
    const detail = new TaskDetailPage(await as('dev'));
    await detail.goto(MOBILE.id, ma2);
    await expect(detail.assigneeSelect).toHaveCount(0);
    await expect(detail.assignee).toContainText('Demo Agent');
  });
  await test.step('Cuando la PM la reasigna a Ana García, queda a su nombre y sigue EN DESARROLLO', async () => {
    const detail = new TaskDetailPage(await as('pm'));
    await detail.goto(MOBILE.id, ma2);
    await detail.assignTo('Ana García');
    await expect(detail.assignee).toContainText('Ana García');
    await expect(detail.statusLine()).toContainText('Estado: EN DESARROLLO');
    await expect(detail.history).toContainText(PERSONAS.pm.displayName);
  });
});

test('la PM reabre una tarea TERMINADA', async ({ as }) => {
  const detail = new TaskDetailPage(await as('pm'));
  await detail.goto(WEBSITE.id, seededTaskId(WEBSITE.id, 'WR-1'));
  await expect(detail.statusLine()).toContainText('Estado: TERMINADA');
  await moveThrough(detail.page, 'EN DESARROLLO');
  const kanban = new KanbanPage(detail.page);
  await kanban.goto(WEBSITE.id);
  await expect(kanban.cardIn('EN_DESARROLLO', 'WR-1')).toBeVisible();
});

test('el historial de la tarea y la auditoría dicen quién hizo cada paso', async ({ as }) => {
  const title = `Audit trail ${uniqueSuffix()}`;
  await taskInQa(await as('dev'), MOBILE.id, title, DEV);
  const qa = await as('qa');
  const review = new ReviewPage(qa);
  await review.goto(MOBILE.id);
  await review.approve(title);

  const pm = await as('pm');
  const kanban = new KanbanPage(pm);
  await kanban.goto(MOBILE.id);
  await kanban.openCard(title);
  const detail = new TaskDetailPage(pm);
  await test.step('El historial nombra al desarrollador en la creación, la asignación y los pasos, y a la QA en la aprobación', async () => {
    const entries = detail.history.getByRole('listitem');
    await expect(entries.filter({ hasText: DEV }).filter({ hasText: 'Creación' })).toHaveCount(1);
    await expect(
      entries.filter({ hasText: DEV }).filter({ hasText: 'Asignación' }),
    ).not.toHaveCount(0);
    await expect(
      entries.filter({ hasText: DEV }).filter({ hasText: 'Cambio de estado' }),
    ).not.toHaveCount(0);
    await expect(
      entries.filter({ hasText: QA }).filter({ hasText: 'Cambio de estado' }),
    ).not.toHaveCount(0);
  });
  await test.step('La auditoría del proyecto, filtrada por Tarea, muestra a la QA con el cambio de estado', async () => {
    await pm.getByRole('link', { name: 'Auditoría', exact: true }).click();
    await pm.getByRole('combobox', { name: 'Filtrar por entidad' }).click();
    await pm.getByRole('option', { name: 'Tarea', exact: true }).click();
    const rows = pm.locator('table.audit-table tbody tr');
    await expect(
      rows
        .filter({ hasText: `${QA} (Humano)` })
        .filter({ hasText: 'Cambio de estado' })
        .first(),
    ).toContainText('TERMINADA');
    // Who it went to, by name, and the fields in Spanish (BUG-30): no id of the database.
    await expect(
      rows
        .filter({ hasText: `${DEV} (Humano)` })
        .filter({ hasText: 'Asignación' })
        .first(),
    ).toContainText(`Responsable: — → ${DEV}`);
    await expect(pm.locator('table.audit-table')).not.toContainText(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/,
    );
  });
});
