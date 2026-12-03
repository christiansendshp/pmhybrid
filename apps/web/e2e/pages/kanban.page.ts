import { expect, type Locator, type Page } from '@playwright/test';
import { dragAndDrop } from '../fixtures/drag';

export type Status = 'PENDIENTE' | 'ASIGNADA' | 'EN_DESARROLLO' | 'QA' | 'TERMINADA';

export const STATUS_LABEL: Record<Status, string> = {
  PENDIENTE: 'PENDIENTE',
  ASIGNADA: 'ASIGNADA',
  EN_DESARROLLO: 'EN DESARROLLO',
  QA: 'QA',
  TERMINADA: 'TERMINADA',
};

/**
 * The project's task views (`/projects/:id/kanban` and its siblings in
 * "Vistas del tablero"). Columns and cards have no accessible name: a column
 * is found by the drop list id the board gives it (`#lane-all-<STATUS>` when
 * ungrouped) and a card is an unnamed `article` found by its text — both are
 * listed as missing `data-testid`s in docs/qa/reporte.md.
 */
export class KanbanPage {
  readonly board: Locator;
  readonly newTaskButton: Locator;
  readonly views: Locator;
  readonly boardAlert: Locator;
  readonly wipNotice: Locator;
  readonly search: Locator;

  constructor(readonly page: Page) {
    this.board = page.getByRole('region', { name: 'Tablero', exact: true });
    this.newTaskButton = page.getByRole('button', { name: 'Nueva tarea' });
    this.views = page.getByRole('navigation', { name: 'Vistas del tablero' });
    this.boardAlert = page.locator('main').getByRole('alert');
    this.wipNotice = page.locator('.wip-notice');
    this.search = page
      .getByRole('search', { name: 'Búsqueda y vista del tablero' })
      .getByRole('searchbox', { name: 'Buscar' });
  }

  /**
   * Opens a view and waits until the project's permissions arrived: until
   * then every permission-gated control is hidden, so asserting an absence
   * earlier would prove nothing.
   */
  async goto(projectId: string, view = 'kanban'): Promise<void> {
    const permissions = this.page.waitForResponse(
      (r) => r.url().includes(`/projects/${projectId}/roles/my-permissions`) && r.ok(),
    );
    await this.page.goto(`/projects/${projectId}/${view}`);
    await permissions;
    if (view === 'kanban') await expect(this.board).toBeVisible();
  }

  column(status: Status, lane = 'all'): Locator {
    return this.page.locator(`#lane-${lane}-${status}`);
  }

  columnTitle(status: Status): Locator {
    return this.page
      .locator('.column')
      .filter({ has: this.column(status) })
      .getByRole('heading', { level: 4 });
  }

  /** The card whose text contains `text` (an external id such as WR-3, or a title). */
  card(text: string | RegExp): Locator {
    return this.board.getByRole('article').filter({ hasText: text });
  }

  cardIn(status: Status, text: string | RegExp): Locator {
    return this.column(status).getByRole('article').filter({ hasText: text });
  }

  async drag(text: string | RegExp, from: Status, to: Status): Promise<void> {
    await dragAndDrop(this.page, this.cardIn(from, text).locator('.card__id'), this.column(to));
  }

  /**
   * A legal drag, and the API's answer to it. The board moves the card before
   * the API answers, so opening the task or reloading right after a bare
   * `drag` can read the task as it was.
   */
  async move(text: string | RegExp, from: Status, to: Status): Promise<void> {
    const answered = this.page.waitForResponse(
      (r) => r.url().includes('/transition') && r.request().method() === 'POST',
    );
    await this.drag(text, from, to);
    await answered;
  }

  view(name: string): Locator {
    return this.views.getByRole('link', { name, exact: true });
  }

  /** Opens a card's task page by its title link; returns the task id from the address. */
  async openCard(text: string): Promise<string> {
    await this.card(text).getByRole('link').first().click();
    await this.page.waitForURL(/\/tasks\/[^/?]+/);
    await expect(this.page.locator('main h2.task-title')).toBeVisible();
    return new URL(this.page.url()).pathname.split('/tasks/')[1];
  }

  /** "{visible} de {total} tareas" above the board. */
  get counter(): Locator {
    return this.page.locator('.board-toolbar__count');
  }

  /** The inline create form (app-task-form; it has no accessible name). */
  get taskForm(): Locator {
    return this.page.locator('app-task-form');
  }

  /** Opens "Nueva tarea" and fills what is given; returns without submitting. */
  async fillNewTask(task: NewTask): Promise<void> {
    await this.newTaskButton.click();
    const form = this.taskForm;
    await expect(form).toBeVisible();
    if (task.title !== undefined) await form.getByLabel('Título').fill(task.title);
    if (task.acceptance !== undefined)
      await form.getByLabel('Criterio de aceptación').fill(task.acceptance);
    if (task.parent !== undefined) {
      await form.getByRole('combobox', { name: 'Depende de (instancia superior)' }).click();
      await this.page.getByRole('option', { name: task.parent, exact: true }).click();
    }
    if (task.priority) {
      await form.getByRole('combobox', { name: 'Prioridad' }).click();
      await this.page.getByRole('option', { name: task.priority, exact: true }).click();
    }
    if (task.startDate) await form.getByLabel('Fecha de inicio').fill(task.startDate);
    if (task.estimatedDate) await form.getByLabel('Fecha estimada').fill(task.estimatedDate);
    if (task.dueDate) await form.getByLabel('Fecha de vencimiento').fill(task.dueDate);
  }

  /** Creates a task through the form and waits for its card. */
  async createTask(task: NewTask & { title: string }): Promise<void> {
    await this.fillNewTask({ parent: PROJECT_LEVEL, acceptance: 'Se verifica a mano', ...task });
    await this.taskForm.getByRole('button', { name: 'Crear tarea' }).click();
    await expect(this.taskForm).toHaveCount(0);
    await expect(this.card(task.title)).toBeVisible();
  }
}

/** The "Depende de (instancia superior)" option for a task with no parent. */
export const PROJECT_LEVEL = 'Ninguna — tarea a nivel de proyecto';

export interface NewTask {
  title?: string;
  acceptance?: string;
  /** An option of "Depende de (instancia superior)": a phase, epic or task name, or PROJECT_LEVEL. */
  parent?: string;
  priority?: 'Sin prioridad' | 'Baja' | 'Media' | 'Alta' | 'Crítica';
  startDate?: string;
  estimatedDate?: string;
  dueDate?: string;
}
