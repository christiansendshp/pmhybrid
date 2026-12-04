import { expect, type Locator, type Page } from '@playwright/test';

/** The id the seed gives a demo task: `<projectId>-task-<key>` (e.g. WR-4 → `…-task-wr-4`). */
export function seededTaskId(projectId: string, externalId: string): string {
  return `${projectId}-task-${externalId.toLowerCase()}`;
}

/**
 * A task's page (`/projects/:id/tasks/:taskId`). Only `Editar tarea`,
 * subtasks, dependencies (task.write) and `Quitar tarea` (task.delete) are
 * gated in the client; the transition buttons and the assignee picker show to
 * every member and only the API refuses (docs/qa/mapa-funcional.md A-04).
 * Sections have no accessible name, so each is scoped by its h3.
 */
export class TaskDetailPage {
  readonly title: Locator;
  readonly actionError: Locator;
  readonly assignee: Locator;
  readonly assigneeSelect: Locator;
  readonly transition: Locator;
  readonly subtasks: Locator;
  readonly dependencies: Locator;
  readonly history: Locator;
  readonly comments: Locator;
  readonly details: Locator;

  constructor(readonly page: Page) {
    // The project header also has h2s (Miembros); the task's own is .task-title.
    this.title = page.locator('main h2.task-title');
    this.actionError = page.locator('main p[role="alert"]');
    this.assignee = this.section('Responsable');
    this.assigneeSelect = page.getByRole('combobox', { name: 'Asignar a', exact: true });
    this.transition = this.section('Transición');
    this.subtasks = this.section('Subtareas');
    this.dependencies = this.section('Dependencias');
    this.history = this.section('Historial');
    this.comments = this.section('Comentarios');
    this.details = this.section('Detalles');
  }

  section(heading: string): Locator {
    return this.page
      .locator('main section')
      .filter({ has: this.page.getByRole('heading', { name: heading, exact: true, level: 3 }) });
  }

  async goto(projectId: string, taskId: string): Promise<void> {
    const permissions = this.page.waitForResponse(
      (r) => r.url().includes(`/projects/${projectId}/roles/my-permissions`) && r.ok(),
    );
    await this.page.goto(`/projects/${projectId}/tasks/${taskId}`);
    await permissions;
    await expect(this.title).toBeVisible();
  }

  /** The names offered by "Asignar a" (opens and closes the list). */
  async assigneeOptions(): Promise<string[]> {
    const options = this.page.getByRole('option');
    // The members arrive after the task itself: a list opened before has no
    // option and does not open, so open it again until it shows them.
    await expect(async () => {
      if ((await options.count()) === 0) await this.assigneeSelect.click();
      await expect(options.first()).toBeVisible({ timeout: 1_000 });
    }).toPass();
    const names = (await options.allTextContents()).map((t) => t.trim());
    await this.page.keyboard.press('Escape');
    await expect(options).toHaveCount(0);
    return names;
  }

  async assignTo(displayName: string): Promise<void> {
    const option = this.page.getByRole('option', { name: displayName, exact: true });
    await expect(async () => {
      if ((await this.page.getByRole('option').count()) === 0) await this.assigneeSelect.click();
      await expect(option).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await option.click();
    await this.assignee.getByRole('button', { name: 'Asignar', exact: true }).click();
  }

  comment(text: string): Locator {
    return this.comments.getByRole('listitem').filter({ hasText: text });
  }

  /** Writes a comment on the task, as any member of its project may (GAP-68). */
  async addComment(text: string): Promise<void> {
    await this.comments.getByRole('textbox', { name: 'Comentario' }).fill(text);
    await this.comments.getByRole('button', { name: 'Comentar' }).click();
    await expect(this.comment(text)).toBeVisible();
  }

  transitionButton(label: string): Locator {
    return this.transition.getByRole('button', { name: label, exact: true });
  }

  /** The value of a "Detalles" entry (a dt/dd pair). */
  detail(term: string): Locator {
    return this.details
      .locator('dt', { hasText: new RegExp(`^${term}$`) })
      .locator('xpath=following-sibling::dd[1]');
  }

  /** The task form (edit or new subtask; app-task-form has no accessible name). */
  get form(): Locator {
    return this.page.locator('app-task-form');
  }

  async addSubtask(subtask: {
    title: string;
    acceptance: string;
    progress?: number;
  }): Promise<void> {
    await this.subtasks.getByRole('button', { name: 'Agregar subtarea' }).click();
    await this.form.getByLabel('Título').fill(subtask.title);
    await this.form.getByLabel('Criterio de aceptación').fill(subtask.acceptance);
    if (subtask.progress !== undefined) {
      await this.form.getByLabel('Progreso %').fill(String(subtask.progress));
    }
    await this.form.getByRole('button', { name: 'Agregar subtarea' }).click();
    await expect(this.form).toHaveCount(0);
    await expect(this.subtasks.getByRole('link', { name: subtask.title })).toBeVisible();
  }

  /** Opens "Editar tarea", applies `fill` to the form and saves it. */
  async edit(fill: (form: Locator) => Promise<void>): Promise<void> {
    await this.page.getByRole('button', { name: 'Editar tarea' }).click();
    await expect(this.form).toBeVisible();
    await fill(this.form);
    await this.form.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(this.form).toHaveCount(0);
  }

  async addDependency(onTitle: string): Promise<void> {
    const select = this.page.getByRole('combobox', { name: 'Añadir dependencia de' });
    const option = this.page.getByRole('option', { name: onTitle, exact: true });
    await expect(async () => {
      if ((await this.page.getByRole('option').count()) === 0) await select.click();
      await expect(option).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await option.click();
    await this.dependencies.getByRole('button', { name: 'Agregar dependencia' }).click();
  }

  /** The number "— Progreso: N %" of the status line. */
  async progress(): Promise<number> {
    const text = (await this.statusLine().textContent()) ?? '';
    const match = text.match(/Progreso:\s*(\d+)/);
    if (!match) throw new Error(`No progress in "${text}"`);
    return Number(match[1]);
  }

  statusLine(): Locator {
    return this.page
      .locator('main p')
      .filter({ hasText: 'Estado: ' })
      .filter({ hasText: 'Progreso:' })
      .first();
  }
}
