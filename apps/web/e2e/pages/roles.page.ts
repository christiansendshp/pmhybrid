import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The role catalog (`/roles`). Everyone reads it; `roles.manage` (global
 * ADMIN) edits a role's permissions. Role names and permission descriptions
 * are shown raw, as the API sends them.
 */
export class RolesPage {
  readonly table: Locator;
  readonly editSection: Locator;
  readonly alert: Locator;

  constructor(private readonly page: Page) {
    this.table = page.getByRole('table', { name: 'Roles' });
    this.editSection = page.locator('section', {
      has: page.getByRole('heading', { name: /^Editar los permisos de / }),
    });
    this.alert = page.locator('main').getByRole('alert');
  }

  async goto(): Promise<void> {
    await this.page.goto('/roles');
    await expect(this.page.getByRole('heading', { name: 'Roles', level: 1 })).toBeVisible();
    await expect(this.row('OWNER')).toBeVisible();
  }

  /** The row of a role, matched on its name cell exactly (`QA` is also inside `task.qa.approve`). */
  row(roleName: string): Locator {
    return this.table
      .getByRole('row')
      .filter({ has: this.page.getByRole('cell', { name: roleName, exact: true }) });
  }

  async edit(roleName: string): Promise<void> {
    await this.row(roleName).getByRole('button', { name: 'Editar' }).click();
    await expect(
      this.page.getByRole('heading', { name: `Editar los permisos de ${roleName}` }),
    ).toBeVisible();
  }

  permission(key: string): Locator {
    return this.editSection.getByRole('checkbox', {
      name: new RegExp(`^${key.replace(/\./g, '\\.')} — `),
    });
  }

  async save(): Promise<void> {
    await this.editSection.getByRole('button', { name: 'Guardar' }).click();
  }

  /** Edits a role's permission set (`grant`/`revoke` keys) and waits for the table to show it. */
  async setPermission(roleName: string, key: string, granted: boolean): Promise<void> {
    await this.edit(roleName);
    const box = this.permission(key);
    if ((await box.isChecked()) !== granted) await box.click();
    await this.save();
    await expect(this.editSection).toHaveCount(0);
    const listed = this.row(roleName)
      .getByRole('listitem')
      .filter({ hasText: new RegExp(`^${key.replace(/\./g, '\\.')}$`) });
    await expect(listed).toHaveCount(granted ? 1 : 0);
  }
}
