import { expect, type Locator, type Page } from '@playwright/test';
import { KanbanPage } from './kanban.page';

/**
 * The review queue (`/projects/:id/review`): the tasks in QA, by reviewer.
 * `Aprobar` needs task.qa.approve, `Rechazar` task.qa.reject (with a reason,
 * posted as a comment and as the note of the move back to development).
 */
export class ReviewPage {
  readonly kanban: KanbanPage;
  readonly alert: Locator;
  readonly empty: Locator;

  constructor(readonly page: Page) {
    this.kanban = new KanbanPage(page);
    this.alert = page.locator('main').getByRole('alert');
    this.empty = page.getByRole('status').filter({ hasText: 'No hay tareas esperando revisión.' });
  }

  async goto(projectId: string): Promise<void> {
    await this.kanban.goto(projectId, 'review');
  }

  item(title: string): Locator {
    return this.page.locator('.review-item').filter({ hasText: title });
  }

  async approve(title: string): Promise<void> {
    await this.item(title).getByRole('button', { name: 'Aprobar' }).click();
    await expect(this.item(title)).toHaveCount(0);
  }

  async openReject(title: string): Promise<Locator> {
    await this.item(title).getByRole('button', { name: 'Rechazar' }).click();
    const reason = this.item(title).getByLabel('Motivo del rechazo (obligatorio)');
    await expect(reason).toBeVisible();
    return reason;
  }

  async reject(title: string, reason: string): Promise<void> {
    const field = await this.openReject(title);
    await field.fill(reason);
    await this.item(title)
      .getByRole('button', { name: 'Rechazar y devolver a desarrollo' })
      .click();
    await expect(this.item(title)).toHaveCount(0);
  }
}
