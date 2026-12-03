import { mkdirSync } from 'node:fs';
import { test as setup, expect } from '../fixtures/test';
import { authFile, openAs, pointAtSuiteApi } from '../fixtures/test';
import { LoginPage } from '../pages/login.page';
import { ProjectShell } from '../pages/project-shell.page';
import { TeamPage } from '../pages/team.page';
import { CREATED_PERSONAS, MOBILE, PERSONAS, WEBSITE } from '../personas/personas';
import { AUTH_DIR } from './env';
import { resetE2eDatabase } from './reset';

/**
 * Runs before every spec (Playwright project `setup`). It puts the database
 * in its known state, then does what an administrator does on a fresh
 * instance, through the UI: creates the people of each project role on the
 * Team page, adds them to the demo projects with their role from each
 * project's header, and signs each one in once to keep a session per role.
 */
setup.describe.configure({ mode: 'serial' });

setup('reset de la base de la suite a su estado conocido', async () => {
  setup.setTimeout(120_000);
  mkdirSync(AUTH_DIR, { recursive: true });
  await resetE2eDatabase({ keepPersonas: false });
});

setup('el ADMIN inicia sesión y crea a las personas de cada rol desde Equipo', async ({ page }) => {
  setup.setTimeout(120_000);
  await new LoginPage(page).signInAndWait(PERSONAS.admin.email, PERSONAS.admin.password);
  await page.context().storageState({ path: authFile('admin') });

  const team = new TeamPage(page);
  await team.goto();
  for (const persona of CREATED_PERSONAS) {
    await team.addPerson({
      name: persona.displayName,
      email: persona.email,
      password: persona.password,
    });
    await expect(team.personRow(persona.displayName)).toContainText(persona.email);
    await expect(team.personRow(persona.displayName)).toContainText('Activo');
  }
});

setup('el ADMIN suma a cada persona a los proyectos demo con su rol', async ({ browser }) => {
  setup.setTimeout(180_000);
  const page = await openAs(browser, 'admin');
  const shell = new ProjectShell(page);
  for (const project of [WEBSITE, MOBILE]) {
    await shell.goto(project.id);
    await expect(shell.title).toHaveText(project.name);
    for (const persona of CREATED_PERSONAS) {
      const role = persona.grants[project.id];
      if (role) await shell.addMember(persona.displayName, role);
    }
  }
  await page.context().close();
});

setup('cada persona inicia sesión y guarda su sesión', async ({ browser }) => {
  setup.setTimeout(120_000);
  for (const persona of CREATED_PERSONAS) {
    const context = await browser.newContext();
    await pointAtSuiteApi(context);
    const page = await context.newPage();
    await new LoginPage(page).signInAndWait(persona.email, persona.password);
    await expect(page.getByText(persona.displayName).first()).toBeVisible();
    await context.storageState({ path: authFile(persona.key) });
    await context.close();
  }
});
