import { expect, type Locator, type Page } from '@playwright/test';

/**
 * A project's settings (`/projects/:id/settings`). Editable with
 * `project.update` (OWNER, PROJECT_ADMIN); everyone else reads a disabled
 * form. Members and roles are not here but in the project header.
 */
export class ProjectSettingsPage {
  readonly form: Locator;
  readonly saveButton: Locator;
  readonly saved: Locator;
  readonly readOnlyNotice: Locator;

  constructor(private readonly page: Page) {
    this.form = page.locator('main form').first();
    this.saveButton = page.getByRole('button', { name: 'Guardar configuración' });
    this.saved = page.getByRole('status').filter({ hasText: 'Configuración guardada.' });
    this.readOnlyNotice = page.getByText(
      'Puedes leer esta configuración; para cambiarla necesitas permiso para editar el proyecto.',
    );
  }

  async goto(projectId: string): Promise<void> {
    const permissions = this.page.waitForResponse(
      (r) => r.url().includes(`/projects/${projectId}/roles/my-permissions`) && r.ok(),
    );
    await this.page.goto(`/projects/${projectId}/settings`);
    await permissions;
    await expect(this.page.getByRole('heading', { name: 'Configuración', level: 2 })).toBeVisible();
  }

  field(label: string): Locator {
    return this.form.getByLabel(label, { exact: true });
  }

  async fill(label: string, value: string): Promise<void> {
    await this.field(label).fill(value);
  }

  async choose(combobox: string, option: string): Promise<void> {
    await this.form.getByRole('combobox', { name: combobox }).click();
    await this.page.getByRole('option', { name: option, exact: true }).click();
  }

  checkbox(name: string): Locator {
    return this.form.getByRole('checkbox', { name });
  }

  async save(): Promise<void> {
    await expect(this.saveButton).toBeEnabled();
    await this.saveButton.click();
    await expect(this.saved).toBeVisible();
  }
}
