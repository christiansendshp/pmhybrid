import { test, expect, resetBeforeAll, signInFresh, uniqueSuffix } from '../../fixtures/test';
import { createAndAssign, moveThrough } from '../../fixtures/flows';
import { KanbanPage } from '../../pages/kanban.page';
import { ProjectShell } from '../../pages/project-shell.page';
import { TaskDetailPage } from '../../pages/task-detail.page';
import { TeamPage, setActive } from '../../pages/team.page';
import { MOBILE, PERSONAS } from '../../personas/personas';

/**
 * Bloque 7 — "Cambio de equipo": alguien se va a mitad de sprint con una
 * tarea EN DESARROLLO. [SUPUESTO A-02] La UI no tiene cómo quitar a un
 * miembro de un proyecto; la baja que sí tiene es la desactivación en Equipo,
 * y es la que usa este recorrido.
 */
resetBeforeAll();

test('Cambio de equipo: quien se va deja una tarea EN DESARROLLO, la PM la reasigna y el trabajo no se pierde', async ({
  as,
  browser,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const leaver = {
    name: `Desarrolladora Saliente ${suffix}`,
    email: `e2e-saliente-${suffix}@pmhybrid.local`,
    password: 'E2e-clave-local-2026',
  };
  const title = `Biometric login ${suffix}`;
  let taskId = '';

  const admin = await as('admin');
  await test.step('Dada una desarrolladora de Mobile App', async () => {
    const team = new TeamPage(admin);
    await team.goto();
    await team.addPerson(leaver);
    const shell = new ProjectShell(admin);
    await shell.goto(MOBILE.id);
    await shell.addMember(leaver.name, 'DEVELOPER');
  });
  const own = await signInFresh(browser, leaver.email, leaver.password);
  await test.step('Que se asigna una tarea, la lleva a EN DESARROLLO y la deja al 60 %', async () => {
    await expect(own.getByRole('heading', { name: 'Panel', level: 1 })).toBeVisible();
    taskId = await createAndAssign(own, MOBILE.id, title, leaver.name);
    await moveThrough(own, 'EN DESARROLLO');
    await new TaskDetailPage(own).edit(async (form) => {
      await form.getByLabel('Progreso %').fill('60');
    });
  });
  await test.step('Cuando se va del equipo (el ADMIN la desactiva), ya no puede seguir', async () => {
    const team = new TeamPage(admin);
    await team.goto();
    await setActive(team.personRow(leaver.name), false);
    await own.reload();
    await expect(own).toHaveURL(/\/login$/);
  });
  const pm = await as('pm');
  const detail = new TaskDetailPage(pm);
  await test.step('Entonces la tarea sigue EN DESARROLLO, fija a su nombre', async () => {
    await detail.goto(MOBILE.id, taskId);
    await expect(detail.statusLine()).toContainText('Estado: EN DESARROLLO');
    await expect(detail.assignee).toContainText(leaver.name);
    await expect(detail.assignee).toContainText('Asignación fija');
  });
  await test.step('Cuando la PM la reasigna al desarrollador del equipo', async () => {
    await detail.assignTo(PERSONAS.dev.displayName);
    await expect(detail.assignee).toContainText(PERSONAS.dev.displayName);
  });
  await test.step('Entonces el trabajo no se pierde: mismo estado, mismo avance e historial con quien la empezó', async () => {
    await expect(detail.statusLine()).toContainText('Estado: EN DESARROLLO');
    await expect(detail.statusLine()).toContainText('60 %');
    await expect(detail.history).toContainText(leaver.name);
    await expect(detail.history).toContainText('Reasignación');
  });
  await test.step('Y el desarrollador la encuentra a su nombre en el tablero', async () => {
    const board = new KanbanPage(await as('dev'));
    await board.goto(MOBILE.id);
    await expect(board.cardIn('EN_DESARROLLO', title)).toContainText(PERSONAS.dev.displayName);
  });
});
