import type { Locator, Page } from '@playwright/test';

/**
 * Drags `source` onto `target` the way a person does with a mouse. Angular
 * CDK's drag and drop starts a drag only after the pointer moved a few pixels
 * with the button down, and tracks every move after that, so a bare
 * `locator.dragTo` (one jump) is not enough: the moves are made in steps.
 */
export async function dragAndDrop(page: Page, source: Locator, target: Locator): Promise<void> {
  await source.scrollIntoViewIfNeeded();
  const from = await source.boundingBox();
  if (!from) throw new Error('dragAndDrop: the card to drag is not visible');
  const startX = from.x + from.width / 2;
  const startY = from.y + Math.min(from.height / 2, 20);
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 8, startY + 8, { steps: 4 });
  await target.scrollIntoViewIfNeeded();
  const to = await target.boundingBox();
  if (!to) throw new Error('dragAndDrop: the column to drop on is not visible');
  const endX = to.x + to.width / 2;
  const endY = to.y + Math.min(to.height / 2, 120);
  await page.mouse.move(endX, endY, { steps: 25 });
  await page.mouse.move(endX + 2, endY + 2, { steps: 2 });
  await page.mouse.up();
}

/**
 * Whether the page asks the API for a task transition while `action` runs.
 * Waits for the request itself (bounded), not for an alert that would come
 * after it: asserting "no alert" right after a drop passes before the API
 * has had time to answer.
 */
export async function sendsTransition(page: Page, action: () => Promise<void>): Promise<boolean> {
  const request = page
    .waitForRequest((r) => r.url().includes('/transition') && r.method() === 'POST', {
      timeout: 4_000,
    })
    .then(
      () => true,
      () => false,
    );
  await action();
  return request;
}
