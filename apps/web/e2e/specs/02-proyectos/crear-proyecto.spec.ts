import { test, expect, resetBeforeAll, uniqueSuffix, useRole } from '../../fixtures/test';
import { fileExists, newProjectFolder, readDoc } from '../../fixtures/docs';
import { MyProjectsPage } from '../../pages/my-projects.page';
import { ProjectShell } from '../../pages/project-shell.page';
import { ProjectSettingsPage } from '../../pages/project-settings.page';
import { PERSONAS } from '../../personas/personas';

/**
 * Bloque 2 — Crear un proyecto (quien lo crea queda OWNER). La carpeta de
 * documentos se elige con "Explorar…", que recorre las carpetas que la API
 * puede ver (en la suite, solo `apps/web/e2e/.work`).
 */
resetBeforeAll();
useRole('admin');

test('crear un proyecto con "Explorar…" y cálculo de progreso andamia su carpeta de documentos', async ({
  page,
}) => {
  const suffix = uniqueSuffix();
  const folderName = `proyecto-${suffix}`;
  const name = `Proyecto E2E ${suffix}`;
  const folder = newProjectFolder(folderName);
  const projects = new MyProjectsPage(page);

  await test.step('Dada una carpeta vacía para los documentos del proyecto', async () => {
    expect(fileExists(folder, 'Roadmap.md')).toBe(false);
  });
  await test.step('Cuando el ADMIN crea el proyecto eligiendo la carpeta con Explorar… y "Peso igual entre hojas"', async () => {
    await projects.goto();
    await projects.create({
      name,
      folderPath: ['projects', folderName],
      description: 'Creado por la suite E2E',
      rollup: 'Peso igual entre hojas',
    });
  });
  await test.step('Entonces figura en Mis proyectos, activo, sin tareas y sin responsable', async () => {
    const row = projects.row(name);
    await expect(row).toContainText('Creado por la suite E2E');
    await expect(row).toContainText('Activo');
    await expect(row).toContainText('Sin tareas');
    await expect(row).toContainText('Sin asignar');
    await expect(row).toContainText('Nunca');
  });
  await test.step('Y la carpeta tiene ahora su Roadmap.md y su Agentslog.md', async () => {
    expect(fileExists(folder, 'Roadmap.md')).toBe(true);
    expect(fileExists(folder, 'Agentslog.md')).toBe(true);
    expect(readDoc(folder, 'Roadmap.md')).toContain('# Roadmap');
  });
  await test.step('Y quien lo creó es su OWNER, y la configuración guarda el cálculo elegido', async () => {
    await projects.row(name).getByRole('link', { name }).click();
    const shell = new ProjectShell(page);
    await expect(shell.title).toHaveText(name);
    await expect(
      shell.memberItem(PERSONAS.admin.displayName).getByRole('button', { name: 'Revocar OWNER' }),
    ).toBeVisible();
    await shell.tab('Configuración').click();
    await expect(page.getByRole('combobox', { name: 'Cálculo de progreso' })).toHaveText(
      'Peso igual entre hojas',
    );
  });
});

test('el líder del proyecto se fija después de crearlo, desde su Configuración [SUPUESTO A-01]', async ({
  page,
}) => {
  const suffix = uniqueSuffix();
  const folderName = `proyecto-lider-${suffix}`;
  const name = `Proyecto con líder ${suffix}`;
  newProjectFolder(folderName);
  const projects = new MyProjectsPage(page);

  await test.step('Dado que el formulario de creación no tiene campo de líder', async () => {
    await projects.goto();
    await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
    await expect(projects.form.getByLabel('Nombre')).toBeVisible();
    await expect(projects.form.getByRole('combobox', { name: /Responsable|Líder/ })).toHaveCount(0);
    await projects.form.getByRole('button', { name: 'Cancelar' }).click();
    await projects.create({ name, folderPath: ['projects', folderName] });
  });
  await test.step('Cuando el OWNER elige un responsable en la Configuración del proyecto', async () => {
    await projects.row(name).getByRole('link', { name }).click();
    const shell = new ProjectShell(page);
    await expect(shell.title).toHaveText(name);
    const projectId = page.url().split('/projects/')[1].split('/')[0];
    const settings = new ProjectSettingsPage(page);
    await settings.goto(projectId);
    await settings.choose('Responsable', `${PERSONAS.admin.displayName} (Humano)`);
    await settings.save();
  });
  await test.step('Entonces el header y Mis proyectos lo muestran como responsable', async () => {
    await expect(page.getByText(`Responsable: ${PERSONAS.admin.displayName}`)).toBeVisible();
    await projects.goto();
    await expect(projects.row(name)).toContainText(PERSONAS.admin.displayName);
  });
});
