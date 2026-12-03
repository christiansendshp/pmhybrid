import { expect, type Locator, type Page } from '@playwright/test';

export interface NewProject {
  name: string;
  /** Folders to open in the picker, from its first root down to the project's folder. */
  folderPath: string[];
  description?: string;
  rollup?: 'Promedio de peso igual' | 'Peso igual entre hojas';
}

/**
 * "Mis proyectos" (`/projects`): the projects the signed-in actor is a member
 * of, with their figures, and the inline form that creates one. The form has
 * no project-lead field (docs/qa/mapa-funcional.md A-01).
 */
export class MyProjectsPage {
  readonly table: Locator;
  readonly form: Locator;
  readonly folderDialog: Locator;

  constructor(private readonly page: Page) {
    this.table = page.getByRole('table', { name: 'Mis proyectos' });
    this.form = page.locator('form.create-form');
    this.folderDialog = page.getByRole('dialog', { name: 'Elegir carpeta de documentos' });
  }

  async goto(): Promise<void> {
    await this.page.goto('/projects');
    await expect(this.page.getByRole('heading', { name: 'Mis proyectos', level: 1 })).toBeVisible();
    await expect(this.table).toBeVisible();
  }

  row(projectName: string): Locator {
    return this.table
      .getByRole('row')
      .filter({ has: this.page.getByRole('link', { name: projectName, exact: true }) });
  }

  /** The cell of a project's row under a column header. */
  async cell(projectName: string, column: string): Promise<Locator> {
    const headers = (await this.table.getByRole('columnheader').allTextContents()).map((h) =>
      h.trim(),
    );
    const index = headers.indexOf(column);
    if (index < 0)
      throw new Error(`No column "${column}" in Mis proyectos (${headers.join(', ')})`);
    return this.row(projectName).locator('td, th').nth(index);
  }

  /** Picks the docs folder with "Explorar…", folder by folder from the picker's first root. */
  async pickFolder(path: string[]): Promise<void> {
    await this.form.getByRole('button', { name: 'Explorar…' }).click();
    await expect(this.folderDialog).toBeVisible();
    const subfolders = this.folderDialog.getByRole('list', { name: 'Subcarpetas' });
    for (const folder of path) {
      await subfolders.getByRole('button', { name: folder, exact: true }).click();
      await expect(this.folderDialog.locator('[aria-current="location"]')).toHaveText(folder);
    }
    await this.folderDialog.getByRole('button', { name: 'Elegir esta carpeta' }).click();
    await expect(this.folderDialog).toHaveCount(0);
  }

  async create(project: NewProject): Promise<void> {
    await this.page.getByRole('button', { name: 'Nuevo proyecto' }).click();
    await this.form.getByLabel('Nombre').fill(project.name);
    await this.pickFolder(project.folderPath);
    await expect(this.form.getByLabel('Ruta de documentos')).not.toHaveValue('');
    if (project.description) await this.form.getByLabel('Descripción').fill(project.description);
    if (project.rollup) {
      await this.form.getByRole('combobox', { name: 'Cálculo de progreso' }).click();
      await this.page.getByRole('option', { name: project.rollup, exact: true }).click();
    }
    await this.form.getByRole('button', { name: 'Crear proyecto' }).click();
    await expect(this.form).toHaveCount(0);
    await expect(this.row(project.name)).toBeVisible();
  }
}
