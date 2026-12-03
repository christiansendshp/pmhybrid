import { expect, type Page } from '@playwright/test';
import { KanbanPage } from '../pages/kanban.page';
import { TaskDetailPage } from '../pages/task-detail.page';

/**
 * Steps several specs need as their "Dado…", done through the UI the way the
 * role does them (no shortcut through the API).
 */

/** Creates a task, opens it, assigns it to `assignee` and returns its id. Leaves the page on the task. */
export async function createAndAssign(
  page: Page,
  projectId: string,
  title: string,
  assignee: string,
): Promise<string> {
  const kanban = new KanbanPage(page);
  const detail = new TaskDetailPage(page);
  await kanban.goto(projectId);
  await kanban.createTask({ title, acceptance: `Criterio de ${title}` });
  const taskId = await kanban.openCard(title);
  await detail.assignTo(assignee);
  await expect(detail.assignee).toContainText(assignee);
  await expect(detail.statusLine()).toContainText('Estado: ASIGNADA');
  return taskId;
}

/** From the task page, presses the transition buttons in order and waits for each new status. */
export async function moveThrough(page: Page, ...labels: string[]): Promise<void> {
  const detail = new TaskDetailPage(page);
  for (const label of labels) {
    await detail.transitionButton(label).click();
    await expect(detail.statusLine()).toContainText(`Estado: ${label}`);
  }
}

/** A task created and carried to QA by `page`'s person, assigned to `assignee`. */
export async function taskInQa(
  page: Page,
  projectId: string,
  title: string,
  assignee: string,
): Promise<string> {
  const taskId = await createAndAssign(page, projectId, title, assignee);
  await moveThrough(page, 'EN DESARROLLO', 'QA');
  return taskId;
}
