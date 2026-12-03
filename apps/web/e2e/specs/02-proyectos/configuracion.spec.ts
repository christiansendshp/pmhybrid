import { test, expect, resetBeforeAll, useRole } from '../../fixtures/test';
import { DEMO_DOCS, editDoc, ledgerEntry } from '../../fixtures/docs';
import { sendsTransition } from '../../fixtures/drag';
import { KanbanPage, STATUS_LABEL } from '../../pages/kanban.page';
import { ProjectShell } from '../../pages/project-shell.page';
import { ProjectSettingsPage } from '../../pages/project-settings.page';
import { TaskDetailPage, seededTaskId } from '../../pages/task-detail.page';
import { MOBILE, PERSONAS, WEBSITE } from '../../personas/personas';

/**
 * Bloque 2 — Configuración del proyecto (OWNER / PROJECT_ADMIN, permiso
 * `project.update`) y su efecto visible en el tablero: límites WIP,
 * aprobación QA requerida y minutos de cierre inmediato.
 */
resetBeforeAll();

test.describe('quién puede cambiar la configuración', () => {
  test('la PROJECT_MANAGER la lee pero no la puede cambiar', async ({ as }) => {
    const pm = new ProjectSettingsPage(await as('pm'));
    await pm.goto(WEBSITE.id);
    await expect(pm.readOnlyNotice).toBeVisible();
    await expect(pm.field('Cierre inmediato (minutos)')).toBeDisabled();
    await expect(pm.saveButton).toHaveCount(0);
  });

  test('con el rol PROJECT_ADMIN, la misma persona la puede cambiar', async ({ as }) => {
    const admin = new ProjectShell(await as('admin'));
    await test.step('Dado que el OWNER le asigna PROJECT_ADMIN a la PM en Mobile App desde el header', async () => {
      await admin.goto(MOBILE.id);
      await admin.assignRole(PERSONAS.pm.displayName, 'PROJECT_ADMIN');
    });
    await test.step('Entonces la PM ve la configuración de Mobile App editable y puede guardarla', async () => {
      const pm = new ProjectSettingsPage(await as('pm'));
      await pm.goto(MOBILE.id);
      await expect(pm.readOnlyNotice).toHaveCount(0);
      await pm.fill('Sin actividad en desarrollo (horas)', '48');
      await pm.save();
      await expect(pm.field('Sin actividad en desarrollo (horas)')).toHaveValue('48');
    });
  });
});

test.describe('efecto en el tablero', () => {
  useRole('admin');

  test('el límite WIP de desarrollo se ve en la columna, y avisa cuando se pasa', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    const settings = new ProjectSettingsPage(page);
    let inDevelopment = 0;

    await test.step('Dado el tablero de Website Relaunch sin límite: la columna muestra solo su cantidad', async () => {
      await kanban.goto(WEBSITE.id);
      const title = (await kanban.columnTitle('EN_DESARROLLO').textContent()) ?? '';
      expect(title).not.toContain('/');
      inDevelopment = Number(title.replace(STATUS_LABEL.EN_DESARROLLO, '').trim());
      expect(inDevelopment).toBeGreaterThan(0);
    });
    await test.step('Cuando el OWNER fija el límite "En desarrollo" igual a esa cantidad', async () => {
      await settings.goto(WEBSITE.id);
      await settings.fill('En desarrollo', String(inDevelopment));
      await settings.save();
    });
    await test.step('Entonces la columna muestra cantidad/límite, sin "excedido"', async () => {
      await kanban.goto(WEBSITE.id);
      await expect(kanban.columnTitle('EN_DESARROLLO')).toHaveText(
        `${STATUS_LABEL.EN_DESARROLLO} ${inDevelopment}/${inDevelopment}`,
      );
    });
    await test.step('Cuando el límite queda por debajo, entonces la columna dice "excedido"', async () => {
      await settings.goto(WEBSITE.id);
      await settings.fill('En desarrollo', String(Math.max(1, inDevelopment - 1)));
      await settings.save();
      await kanban.goto(WEBSITE.id);
      await expect(kanban.columnTitle('EN_DESARROLLO')).toContainText('excedido');
    });
  });

  test('con revisor independiente exigido, el tablero lo pide antes de pasar a QA y el detalle lo deja elegir', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    const settings = new ProjectSettingsPage(page);
    const detail = new TaskDetailPage(page);
    const asking = page.getByRole('dialog', { name: 'Pasar a QA' });
    const qaReviewer = page.getByRole('option', {
      name: `${PERSONAS.qa.displayName} (Humano)`,
      exact: true,
    });

    await test.step('Dado que el OWNER exige un revisor independiente en Mobile App', async () => {
      await settings.goto(MOBILE.id);
      await settings.checkbox('Exigir un revisor independiente para pasar una tarea a QA').check();
      await settings.save();
    });
    await test.step('Cuando arrastra MA-2 de EN DESARROLLO a QA y cancela el pedido de revisor, entonces no se pide el cambio y la tarjeta sigue', async () => {
      await kanban.goto(MOBILE.id);
      const sent = await sendsTransition(page, async () => {
        await kanban.drag('MA-2', 'EN_DESARROLLO', 'QA');
        await asking.getByRole('button', { name: 'Cancelar' }).click();
      });
      expect(sent).toBe(false);
      await expect(kanban.cardIn('EN_DESARROLLO', 'MA-2')).toBeVisible();
      await expect(kanban.cardIn('QA', 'MA-2')).toHaveCount(0);
    });
    await test.step('Cuando la arrastra otra vez y elige a la QA como revisora, entonces queda en QA', async () => {
      await kanban.drag('MA-2', 'EN_DESARROLLO', 'QA');
      await asking.getByRole('combobox', { name: 'Revisor' }).click();
      await qaReviewer.click();
      const answered = page.waitForResponse(
        (r) => r.url().includes('/transition') && r.request().method() === 'POST' && r.ok(),
      );
      await asking.getByRole('button', { name: 'Pasar a QA' }).click();
      await answered;
      await expect(kanban.cardIn('QA', 'MA-2')).toBeVisible();
    });
    await test.step('Y el detalle la muestra con su revisora', async () => {
      await detail.goto(MOBILE.id, seededTaskId(MOBILE.id, 'MA-2'));
      await expect(detail.statusLine()).toContainText('Estado: QA');
      await expect(detail.detail('Revisor')).toContainText(PERSONAS.qa.displayName);
    });
    await test.step('Cuando desde el detalle la devuelve y la vuelve a pasar a QA eligiendo revisora, entonces queda en QA', async () => {
      await detail.transitionButton('EN DESARROLLO').click();
      await expect(detail.statusLine()).toContainText('Estado: EN DESARROLLO');
      await detail.transition.getByRole('combobox', { name: /Revisor/ }).click();
      await qaReviewer.click();
      await detail.transitionButton('QA').click();
      await expect(detail.statusLine()).toContainText('Estado: QA');
    });
  });

  test('los minutos de cierre inmediato deciden qué tarjeta lleva "Cierre inmediato"', async ({
    page,
  }) => {
    const kanban = new KanbanPage(page);
    const shell = new ProjectShell(page);
    const settings = new ProjectSettingsPage(page);

    await test.step('Dado que el registro dice que WR-1 se inició 2 minutos antes de cerrarse', async () => {
      editDoc(
        DEMO_DOCS.website,
        'Agentslog.md',
        '## [2026-08-10T09:00:00.000Z] | Ana García | WR-1 | DONE',
        `${ledgerEntry({
          at: '2026-08-10T08:58:00.000Z',
          agent: 'Ana García',
          id: 'WR-1',
          word: 'IN_PROGRESS',
          summary: 'Started: Kickoff workshop',
        })}\n\n## [2026-08-10T09:00:00.000Z] | Ana García | WR-1 | DONE`,
      );
      await shell.goto(WEBSITE.id);
      await shell.syncNow();
    });
    await test.step('Entonces, con el valor por defecto (5 minutos), la tarjeta de WR-1 dice "Cierre inmediato"', async () => {
      await kanban.goto(WEBSITE.id);
      await expect(kanban.cardIn('TERMINADA', 'WR-1')).toContainText('Cierre inmediato');
    });
    await test.step('Cuando el OWNER baja el cierre inmediato a 1 minuto, entonces ya no lo dice', async () => {
      await settings.goto(WEBSITE.id);
      await settings.fill('Cierre inmediato (minutos)', '1');
      await settings.save();
      await kanban.goto(WEBSITE.id);
      await expect(kanban.cardIn('TERMINADA', 'WR-1')).toBeVisible();
      await expect(kanban.cardIn('TERMINADA', 'WR-1')).not.toContainText('Cierre inmediato');
    });
  });
});
