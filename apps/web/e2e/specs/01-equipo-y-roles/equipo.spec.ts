import {
  test,
  expect,
  resetBeforeAll,
  signInFresh,
  uniqueSuffix,
  useRole,
} from '../../fixtures/test';
import { KanbanPage } from '../../pages/kanban.page';
import { ProjectShell } from '../../pages/project-shell.page';
import { TaskDetailPage, seededTaskId } from '../../pages/task-detail.page';
import { TeamPage, setActive } from '../../pages/team.page';
import { WEBSITE } from '../../personas/personas';

/**
 * Bloque 1 — Equipo (ADMIN). Alta de personas y agentes IA desde la página
 * Equipo, y lo que cambia cuando se desactiva a alguien.
 */
resetBeforeAll();
useRole('admin');

const PASSWORD = 'E2e-clave-local-2026';

function newPerson(label: string) {
  const suffix = uniqueSuffix();
  return {
    name: `${label} ${suffix}`,
    email: `e2e-${label.toLowerCase()}-${suffix}@pmhybrid.local`,
    password: PASSWORD,
  };
}

test.describe('Equipo: altas', () => {
  test('el ADMIN da de alta una persona y queda activa en la lista', async ({ page }) => {
    const team = new TeamPage(page);
    const person = newPerson('Alta');
    await test.step('Dado el ADMIN en Equipo', async () => {
      await team.goto();
    });
    await test.step('Cuando agrega una persona con nombre, email y contraseña inicial', async () => {
      await team.addPerson(person);
    });
    await test.step('Entonces figura en Personas con su email y estado Activo', async () => {
      const row = team.personRow(person.name);
      await expect(row).toContainText(person.email);
      await expect(row.getByText('Activo', { exact: true })).toBeVisible();
      await expect(row.getByRole('button', { name: 'Desactivar', exact: true })).toBeVisible();
    });
    await test.step('Y puede iniciar sesión con esa contraseña', async () => {
      const own = await signInFresh(page.context().browser()!, person.email, person.password);
      await expect(own.getByRole('heading', { name: 'Panel', level: 1 })).toBeVisible();
      await expect(own.getByText(person.name).first()).toBeVisible();
      await own.context().close();
    });
  });

  test('el ADMIN da de alta un agente IA con su firma en el registro y su rol de etapa', async ({
    page,
  }) => {
    const team = new TeamPage(page);
    const suffix = uniqueSuffix();
    const agent = { name: `Revisor IA ${suffix}`, ledgerName: `revisor-ia-${suffix}` };
    await team.goto();
    await test.step('Cuando agrega un agente con proveedor, nombre en el registro y rol Revisión (QA)', async () => {
      await team.addAgent({
        name: agent.name,
        provider: 'claude',
        ledgerName: agent.ledgerName,
        role: 'Revisión (QA)',
      });
    });
    await test.step('Entonces la fila muestra proveedor, firma, rol y estado', async () => {
      const row = team.agentRow(agent.name);
      await expect(row).toContainText('Agente IA');
      await expect(row).toContainText('claude');
      await expect(row.locator('code')).toHaveText(agent.ledgerName);
      await expect(row).toContainText('Revisión (QA)');
      await expect(row.getByText('Activo', { exact: true })).toBeVisible();
    });
    await test.step('Y la tabla de identidad para AGENTS.md lo incluye con su rol QA', async () => {
      await expect(page.getByLabel('Tabla Agent identity en Markdown')).toContainText(
        `| ${agent.ledgerName} | AI | — | QA |`,
      );
    });
  });
});

test.describe('Equipo: desactivación', () => {
  test('una persona desactivada no puede iniciar sesión', async ({ page, browser }) => {
    const team = new TeamPage(page);
    const person = newPerson('Baja');
    await team.goto();
    await team.addPerson(person);
    await test.step('Cuando el ADMIN la desactiva', async () => {
      await setActive(team.personRow(person.name), false);
    });
    await test.step('Entonces su intento de iniciar sesión se rechaza y sigue en el login', async () => {
      const attempt = await signInFresh(browser, person.email, person.password);
      await expect(attempt.getByRole('alert')).toHaveText('Email o contraseña inválidos.');
      await expect(attempt).toHaveURL(/\/login$/);
      await attempt.context().close();
    });
  });

  test('Mostrar inactivos vuelve a mostrar a la persona desactivada, y Activar la recupera', async ({
    page,
  }) => {
    const team = new TeamPage(page);
    const person = newPerson('Inactiva');
    await team.goto();
    await team.addPerson(person);
    await test.step('Cuando el ADMIN la desactiva, entonces desaparece de la lista', async () => {
      await setActive(team.personRow(person.name), false);
      await expect(team.personRow(person.name)).toHaveCount(0);
    });
    await test.step('Cuando marca Mostrar inactivos, entonces vuelve a verse como Inactivo', async () => {
      await expect(team.showInactive()).toHaveAccessibleName(/^Mostrar inactivos \(\d+\)$/);
      await team.showInactive().check();
      const row = team.personRow(person.name);
      await expect(row.getByText('Inactivo', { exact: true })).toBeVisible();
      await expect(row.getByRole('button', { name: 'Activar', exact: true })).toBeVisible();
    });
    await test.step('Cuando la reactiva, entonces vuelve a estar Activo', async () => {
      await setActive(team.personRow(person.name), true);
      await expect(team.personRow(person.name).getByText('Activo', { exact: true })).toBeVisible();
    });
  });

  test('una persona desactivada desaparece de las asignaciones del proyecto [SUPUESTO A-12]', async ({
    page,
  }) => {
    const team = new TeamPage(page);
    const shell = new ProjectShell(page);
    const detail = new TaskDetailPage(page);
    const person = newPerson('Asignable');
    const wr4 = seededTaskId(WEBSITE.id, 'WR-4');

    await test.step('Dada una persona miembro DEVELOPER de Website Relaunch', async () => {
      await team.goto();
      await team.addPerson(person);
      await shell.goto(WEBSITE.id);
      await shell.addMember(person.name, 'DEVELOPER');
    });
    await test.step('Y que figura entre las opciones de "Asignar a" de WR-4', async () => {
      await detail.goto(WEBSITE.id, wr4);
      expect(await detail.assigneeOptions()).toContain(person.name);
    });
    await test.step('Cuando el ADMIN la desactiva en Equipo', async () => {
      await team.goto();
      await setActive(team.personRow(person.name), false);
      await expect(team.personRow(person.name)).toHaveCount(0);
    });
    await test.step('Entonces ya no figura entre las opciones de "Asignar a"', async () => {
      await detail.goto(WEBSITE.id, wr4);
      const options = await detail.assigneeOptions();
      expect(options).not.toContain(person.name);
    });
  });

  test('un agente IA desactivado desaparece de las asignaciones del proyecto [SUPUESTO A-12]', async ({
    page,
  }) => {
    const team = new TeamPage(page);
    const detail = new TaskDetailPage(page);
    const kanban = new KanbanPage(page);
    const wr4 = seededTaskId(WEBSITE.id, 'WR-4');

    const codexLane = page.getByRole('region', { name: /^Codex Agente IA/ });
    await test.step('Dado Codex, agente miembro de Website Relaunch, entre las opciones de "Asignar a" y con su carril en "Por agente"', async () => {
      await detail.goto(WEBSITE.id, wr4);
      expect(await detail.assigneeOptions()).toContain('Codex');
      await kanban.goto(WEBSITE.id, 'agents');
      await expect(codexLane).toBeVisible();
    });
    await test.step('Cuando el ADMIN lo desactiva en Equipo', async () => {
      await team.goto();
      await setActive(team.agentRow('Codex'), false);
      await expect(team.agentRow('Codex')).toHaveCount(0);
    });
    await test.step('Entonces ya no figura entre las opciones de "Asignar a" ni tiene carril en "Por agente"', async () => {
      await detail.goto(WEBSITE.id, wr4);
      const options = await detail.assigneeOptions();
      expect(options).not.toContain('Codex');
      await kanban.goto(WEBSITE.id, 'agents');
      // The other agent of the project keeps its lane: the view is there, only Codex left it.
      await expect(page.getByRole('region', { name: /^Demo Agent Agente IA/ })).toBeVisible();
      await expect(codexLane).toHaveCount(0);
    });
  });
});
