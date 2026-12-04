import {
  test,
  expect,
  resetBeforeAll,
  signInFresh,
  uniqueSuffix,
  useRole,
} from '../../fixtures/test';
import { createAndAssign } from '../../fixtures/flows';
import { KanbanPage } from '../../pages/kanban.page';
import { ProjectShell } from '../../pages/project-shell.page';
import { TeamPage } from '../../pages/team.page';
import { MOBILE, PERSONAS, WEBSITE } from '../../personas/personas';

/**
 * Bloque 1 — Miembros de un proyecto. Se suman, reciben roles y se quitan desde
 * el header del proyecto (no desde su Configuración).
 */
resetBeforeAll();
useRole('admin');

const PASSWORD = 'E2e-clave-local-2026';

test('el ADMIN suma a una persona a Mobile App como QA: ve el proyecto y puede aprobar', async ({
  page,
  browser,
}) => {
  const suffix = uniqueSuffix();
  const person = {
    name: `Miembro QA ${suffix}`,
    email: `e2e-miembro-${suffix}@pmhybrid.local`,
    password: PASSWORD,
  };
  await test.step('Dada una persona nueva, sin proyectos', async () => {
    const team = new TeamPage(page);
    await team.goto();
    await team.addPerson(person);
  });
  await test.step('Cuando el ADMIN la agrega como miembro QA de Mobile App', async () => {
    const shell = new ProjectShell(page);
    await shell.goto(MOBILE.id);
    await shell.addMember(person.name, 'QA');
  });
  const own = await signInFresh(browser, person.email, person.password);
  await test.step('Entonces en Mis proyectos ve Mobile App y no Website Relaunch', async () => {
    await expect(own.getByRole('heading', { name: 'Panel', level: 1 })).toBeVisible();
    await own
      .getByRole('navigation', { name: 'Navegación principal' })
      .getByRole('link', { name: 'Mis proyectos' })
      .click();
    const table = own.getByRole('table', { name: 'Mis proyectos' });
    await expect(table.getByRole('link', { name: MOBILE.name })).toBeVisible();
    await expect(table.getByRole('link', { name: WEBSITE.name })).toHaveCount(0);
  });
  await test.step('Y en la cola de revisión puede aprobar la tarea en QA', async () => {
    const kanban = new KanbanPage(own);
    await kanban.goto(MOBILE.id, 'review');
    const item = own.locator('.review-item').filter({ hasText: 'Implement payments' });
    await expect(item.getByRole('button', { name: 'Aprobar' })).toBeVisible();
  });
  await own.context().close();
});

test('revocar el rol de proyecto le quita al miembro las acciones de ese rol', async ({
  page,
  browser,
}) => {
  const suffix = uniqueSuffix();
  const person = {
    name: `Miembro Revocado ${suffix}`,
    email: `e2e-revocado-${suffix}@pmhybrid.local`,
    password: PASSWORD,
  };
  const team = new TeamPage(page);
  await team.goto();
  await team.addPerson(person);
  const shell = new ProjectShell(page);
  await shell.goto(WEBSITE.id);
  await shell.addMember(person.name, 'DEVELOPER');

  const own = await signInFresh(browser, person.email, person.password);
  await expect(own.getByRole('heading', { name: 'Panel', level: 1 })).toBeVisible();
  const kanban = new KanbanPage(own);
  await test.step('Dado que como DEVELOPER ve "Nueva tarea"', async () => {
    await kanban.goto(WEBSITE.id);
    await expect(kanban.newTaskButton).toBeVisible();
  });
  await test.step('Cuando el ADMIN le revoca DEVELOPER desde el header del proyecto', async () => {
    await shell.revokeRole(person.name, 'DEVELOPER');
  });
  await test.step('Entonces sigue viendo el tablero pero ya no "Nueva tarea"', async () => {
    await kanban.goto(WEBSITE.id);
    await expect(kanban.card('WR-3')).toBeVisible();
    await expect(kanban.newTaskButton).toHaveCount(0);
  });
  await own.context().close();
});

test('baja de miembro: al quitarlo, sus asignaciones y roles en el proyecto desaparecen de la UI', async ({
  page,
  browser,
}) => {
  const suffix = uniqueSuffix();
  const person = {
    name: `Miembro Saliente ${suffix}`,
    email: `e2e-baja-${suffix}@pmhybrid.local`,
    password: PASSWORD,
  };
  const title = `Tarea de quien sale ${suffix}`;
  const shell = new ProjectShell(page);
  const kanban = new KanbanPage(page);
  await test.step('Dada una persona DEVELOPER de Website Relaunch con una tarea asignada', async () => {
    const team = new TeamPage(page);
    await team.goto();
    await team.addPerson(person);
    await shell.goto(WEBSITE.id);
    await shell.addMember(person.name, 'DEVELOPER');
    await createAndAssign(page, WEBSITE.id, title, person.name);
    await kanban.goto(WEBSITE.id);
    await expect(kanban.cardIn('ASIGNADA', title)).toContainText(person.name);
  });
  await test.step('Cuando el ADMIN la quita desde el header del proyecto y confirma', async () => {
    await shell.removeMember(person.name);
  });
  await test.step('Entonces el tablero que tiene delante muestra la tarea PENDIENTE y sin su nombre', async () => {
    await expect(kanban.cardIn('PENDIENTE', title)).toBeVisible();
    await expect(kanban.card(title)).not.toContainText(person.name);
  });
  await test.step('Y ella ya no ve el proyecto', async () => {
    const own = await signInFresh(browser, person.email, person.password);
    await expect(own.getByRole('heading', { name: 'Panel', level: 1 })).toBeVisible();
    await own
      .getByRole('navigation', { name: 'Navegación principal' })
      .getByRole('link', { name: 'Mis proyectos' })
      .click();
    await expect(own.getByText('Todavía no eres miembro de ningún proyecto.')).toBeVisible();
    await own.context().close();
  });
});

test('un DEVELOPER ve a los miembros del proyecto sin control para quitarlos', async ({ as }) => {
  const page = await as('dev');
  await new KanbanPage(page).goto(WEBSITE.id);
  const shell = new ProjectShell(page);
  await expect(shell.memberItem(PERSONAS.pm.displayName)).toBeVisible();

  await expect(shell.members.getByRole('button', { name: /^Quitar a / })).toHaveCount(0);
});
