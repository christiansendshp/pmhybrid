import { test, expect, type Page } from '@playwright/test';
import { SEEDED_BOARD } from './seeded-board';

/**
 * A title is a person's or a document's text, and can be one long word (Roadmap
 * GAP-56): the dashboard, the progress of a project and a task grew some two
 * thousand pixels wider than a phone with one of 300 characters, and the
 * dashboard's link to the conflicts was 20px tall. The answers of the API are
 * rewritten here, so it does not depend on what a database happens to hold.
 */
const LONG_WORD = 'x'.repeat(300);

const NOTHING = { count: 0, tasks: [] };

const NEWS = {
  generatedAt: '2026-12-01T12:00:00.000Z',
  projects: [
    {
      projectId: SEEDED_BOARD.id,
      name: LONG_WORD,
      since: '2026-11-30T12:00:00.000Z',
      done: NOTHING,
      blocked: {
        count: 1,
        tasks: [{ id: SEEDED_BOARD.taskId, externalId: 'WR-3', title: LONG_WORD }],
      },
      unblocked: NOTHING,
      newScope: NOTHING,
      conflicts: 1,
    },
  ],
};

// Answered here, without the server: the real answer reads every project of the person, which takes
// seconds on a filled database.
async function newsWithALongTitle(page: Page) {
  await page.route('**/dashboard/since-last-visit', (route) =>
    route.fulfill({
      json: NEWS,
      headers: { 'access-control-allow-origin': route.request().headers()['origin'] ?? '*' },
    }),
  );
}

/** Every answer of the API names the seeded task with the long word. */
async function seededTaskWithALongTitle(page: Page) {
  await page.route('**/*', async (route) => {
    if (!['fetch', 'xhr'].includes(route.request().resourceType())) {
      return route.continue();
    }
    const response = await route.fetch();
    const body = (await response.text()).replaceAll(SEEDED_BOARD.taskTitle, LONG_WORD);
    return route.fulfill({ response, body });
  });
}

function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test.describe('a title with no spaces, on a phone (Roadmap GAP-56)', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  // A page goes on asking after what a test looked for is on screen, and a request still being answered
  // here when its test ends fails the test that follows (Roadmap GAP-69). Nobody waits for that answer,
  // so its error is dropped: waiting for it let the first one answered release the others, which then
  // failed this test (Roadmap GAP-71).
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('does not widen the dashboard', async ({ page }) => {
    await newsWithALongTitle(page);
    await page.goto('/dashboard');
    const news = page.getByRole('region', { name: 'Desde tu última visita' });
    await expect(news.getByRole('link', { name: LONG_WORD }).first()).toBeVisible();

    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  });

  for (const view of ['progress', 'dependencies', 'risks']) {
    test(`does not widen the ${view} of a project`, async ({ page }) => {
      await seededTaskWithALongTitle(page);
      await page.goto(`/projects/${SEEDED_BOARD.id}/${view}`);
      // The link's name starts with the task's id on some views.
      await expect(page.getByRole('link', { name: LONG_WORD }).first()).toBeVisible();

      expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
    });
  }

  test('does not widen the page of the task', async ({ page }) => {
    await seededTaskWithALongTitle(page);
    await page.goto(`/projects/${SEEDED_BOARD.id}/tasks/${SEEDED_BOARD.taskId}`);
    await expect(page.getByRole('heading', { name: LONG_WORD })).toBeVisible();

    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  });
});

test('the link to the new conflicts is a target of 24px (WCAG 2.5.8, Roadmap GAP-56)', async ({
  page,
}) => {
  await newsWithALongTitle(page);
  await page.goto('/dashboard');

  const box = await page.getByRole('link', { name: 'Ver los conflictos' }).boundingBox();

  expect(box!.height).toBeGreaterThanOrEqual(24);
});
