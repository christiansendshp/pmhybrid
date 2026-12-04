import { expect, type Locator, type Page } from '@playwright/test';

export type ProjectTab =
  | 'kanban'
  | 'list'
  | 'review'
  | 'agents'
  | 'waiting'
  | 'dependencies'
  | 'timeline'
  | 'progress'
  | 'pace'
  | 'risks'
  | 'report'
  | 'documents'
  | 'conflicts'
  | 'audit'
  | 'settings';

/**
 * The header every project page renders inside (`/projects/:id/...`): the
 * project's name (h1), the sync line and its button, the members with their
 * roles, and the tabs. Members and project roles are managed here, not in the
 * project's settings.
 */
export class ProjectShell {
  readonly title: Locator;
  readonly syncButton: Locator;
  readonly members: Locator;
  readonly tabs: Locator;
  readonly syncEntryErrors: Locator;

  constructor(readonly page: Page) {
    this.title = page.getByRole('heading', { level: 1 });
    this.syncButton = page.getByRole('button', { name: /^(Sincronizar ahora|Sincronizando…)$/ });
    this.members = page.getByRole('region', { name: /^Miembros/ });
    this.tabs = page.getByRole('navigation', { name: 'Secciones del proyecto' });
    this.syncEntryErrors = page.locator('.sync-entry-errors');
  }

  async goto(projectId: string, tab: ProjectTab = 'kanban'): Promise<void> {
    await this.page.goto(`/projects/${projectId}/${tab}`);
    await expect(this.title).toBeVisible();
  }

  /**
   * Runs "Sincronizar ahora" and waits for the run's answer, then for the
   * button to be back. Waiting for the button alone is not enough: right after
   * the click it can still read "Sincronizar ahora" (the page has not yet
   * shown "Sincronizando…"), and the header would still show the run before.
   */
  async syncNow(): Promise<void> {
    const button = this.page.getByRole('button', { name: 'Sincronizar ahora' });
    await expect(button).toBeEnabled();
    const answered = this.page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/sync'),
      { timeout: 30_000 },
    );
    await button.click();
    await answered;
    await expect(this.page.getByRole('button', { name: 'Sincronizar ahora' })).toBeEnabled({
      timeout: 30_000,
    });
  }

  memberItem(displayName: string): Locator {
    return this.members.getByRole('listitem').filter({ hasText: displayName }).first();
  }

  /** Adds an actor as a member with a project role, as a holder of project.members/roles.manage. */
  async addMember(displayName: string, roleName: string): Promise<void> {
    await this.members.getByRole('combobox', { name: 'Actor para agregar como miembro' }).click();
    await this.page.getByRole('option', { name: displayName, exact: true }).click();
    await this.members.getByRole('combobox', { name: 'Rol para asignar al nuevo miembro' }).click();
    await this.page.getByRole('option', { name: roleName, exact: true }).click();
    await this.members.getByRole('button', { name: 'Agregar miembro' }).click();
    await expect(this.memberItem(displayName)).toBeVisible();
    await expect(
      this.memberItem(displayName).getByRole('button', { name: `Revocar ${roleName}` }),
    ).toBeVisible();
  }

  /** Grants one more project role to an existing member, through the picker named for them (BUG-21). */
  async assignRole(displayName: string, roleName: string): Promise<void> {
    const item = this.memberItem(displayName);
    await item
      .getByRole('combobox', { name: `Rol para asignar a ${displayName}`, exact: true })
      .click();
    await this.page.getByRole('option', { name: roleName, exact: true }).click();
    await item.getByRole('button', { name: 'Asignar', exact: true }).click();
    await expect(item.getByRole('button', { name: `Revocar ${roleName}` })).toBeVisible();
  }

  async revokeRole(displayName: string, roleName: string): Promise<void> {
    const item = this.memberItem(displayName);
    await item.getByRole('button', { name: `Revocar ${roleName}` }).click();
    await expect(item.getByRole('button', { name: `Revocar ${roleName}` })).toHaveCount(0);
  }

  /** Takes a member out of the project, answering the confirmation the header asks (GAP-67). */
  async removeMember(displayName: string): Promise<void> {
    const item = this.memberItem(displayName);
    await item.getByRole('button', { name: `Quitar a ${displayName} del proyecto` }).click();
    await item.getByRole('button', { name: 'Quitar del proyecto', exact: true }).click();
    await expect(item).toHaveCount(0);
  }

  tab(name: string): Locator {
    return this.tabs.getByRole('link', { name, exact: true });
  }
}
