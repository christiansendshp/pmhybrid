import { test, expect, resetBeforeAll, uniqueSuffix } from '../../fixtures/test';
import { DEMO_DOCS, readDoc } from '../../fixtures/docs';
import { moveThrough } from '../../fixtures/flows';
import { KanbanPage } from '../../pages/kanban.page';
import { ReviewPage } from '../../pages/review.page';
import { TaskDetailPage } from '../../pages/task-detail.page';
import { MOBILE, PERSONAS } from '../../personas/personas';

/**
 * Bloque 7 — "Sprint completo" en Mobile App, épica Payments.
 * [SUPUESTO A-14] La UI no tiene cómo crear una épica (la API sí): el sprint
 * usa la épica sembrada "Payments", que ya tiene MA-3 en QA. "Cerrar la
 * épica" es dejar todas sus tareas en TERMINADA.
 */
resetBeforeAll();

test('Sprint completo: la PM planifica, el desarrollo llega a QA, QA rechaza y aprueba, la PM cierra la épica y todo lo refleja', async ({
  as,
}) => {
  test.setTimeout(240_000);
  const suffix = uniqueSuffix();
  const webhooks = `Payment webhooks ${suffix}`;
  const refunds = `Refund flow ${suffix}`;
  const reason = `Falta el reintento ante un 5xx ${suffix}`;
  const DEV = PERSONAS.dev.displayName;

  const pm = await as('pm');
  const dev = await as('dev');
  const qa = await as('qa');
  const pmBoard = new KanbanPage(pm);
  const pmDetail = new TaskDetailPage(pm);

  await test.step('La PM crea dos tareas en la épica Payments y declara que reembolsos depende de webhooks', async () => {
    await pmBoard.goto(MOBILE.id);
    await pmBoard.createTask({
      title: webhooks,
      acceptance: 'Cada evento se procesa una vez',
      parent: 'Payments',
    });
    await pmBoard.createTask({
      title: refunds,
      acceptance: 'El reembolso llega al cliente',
      parent: 'Payments',
    });
    await pmBoard.openCard(refunds);
    await pmDetail.addDependency(webhooks);
    await expect(pmDetail.dependencies.getByText(webhooks)).toBeVisible();
  });
  await test.step('La PM asigna webhooks al desarrollador (humano) y reembolsos a Codex (agente)', async () => {
    await pmBoard.goto(MOBILE.id);
    await pmBoard.openCard(webhooks);
    await pmDetail.assignTo(DEV);
    await pmBoard.goto(MOBILE.id);
    await pmBoard.openCard(refunds);
    await pmDetail.assignTo('Codex');
    await pmBoard.goto(MOBILE.id);
    await expect(pmBoard.cardIn('ASIGNADA', webhooks)).toContainText(`${DEV}Humano`);
    await expect(pmBoard.cardIn('ASIGNADA', refunds)).toContainText('CodexAgente IA');
    await expect(pmBoard.cardIn('ASIGNADA', refunds)).toContainText(/Depende de 1\s*·\s*1 abierta/);
  });
  await test.step('El desarrollador lleva las dos a QA', async () => {
    const board = new KanbanPage(dev);
    for (const title of [webhooks, refunds]) {
      await board.goto(MOBILE.id);
      await board.openCard(title);
      await moveThrough(dev, 'EN DESARROLLO', 'QA');
    }
  });
  await test.step('La QA rechaza reembolsos con un motivo y aprueba webhooks', async () => {
    const review = new ReviewPage(qa);
    await review.goto(MOBILE.id);
    await review.reject(refunds, reason);
    await review.approve(webhooks);
  });
  await test.step('El desarrollador ve el motivo, corrige y vuelve a mandar reembolsos a QA', async () => {
    const board = new KanbanPage(dev);
    await board.goto(MOBILE.id);
    await board.openCard(refunds);
    const detail = new TaskDetailPage(dev);
    await expect(detail.statusLine()).toContainText('Estado: EN DESARROLLO');
    await expect(detail.history).toContainText(reason);
    await moveThrough(dev, 'QA');
  });
  await test.step('La PM cierra la épica: aprueba reembolsos y MA-3, lo último de Payments en QA', async () => {
    const review = new ReviewPage(pm);
    await review.goto(MOBILE.id);
    await review.approve(refunds);
    await review.approve('Implement payments');
    await expect(review.empty).toBeVisible();
  });
  await test.step('Progreso: la épica Payments está al 100 %', async () => {
    await pm.goto(`/projects/${MOBILE.id}/progress`);
    await expect(pm.getByRole('progressbar', { name: 'Progreso de Payments' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
  });
  await test.step('Panel: ya no hay tareas en QA y hay tres terminadas más (8)', async () => {
    await pm.goto('/dashboard');
    const counts = pm.getByRole('region', { name: 'Resumen' }).locator('ul.status-counts > li');
    await expect(counts.filter({ hasText: 'QA' })).toHaveText('0 QA');
    await expect(counts.filter({ hasText: 'Terminada' })).toHaveText('8 Terminada');
  });
  await test.step('Informe: "Qué se terminó" nombra las dos tareas del sprint', async () => {
    await pm.goto(`/projects/${MOBILE.id}/report`);
    const report = pm.getByRole('article', { name: 'Informe de estado' });
    await expect(report).toContainText(webhooks);
    await expect(report).toContainText(refunds);
  });
  await test.step('Roadmap: las filas de las dos tareas y la de MA-3 dicen TERMINADA', async () => {
    const rows = readDoc(DEMO_DOCS.mobile, 'Roadmap.md').split('\n');
    for (const needle of [webhooks, refunds, '| MA-3 |']) {
      const row = rows.find((line) => line.includes(needle));
      expect(row, needle).toBeDefined();
      expect(row).toContain('| TERMINADA |');
    }
  });
});
