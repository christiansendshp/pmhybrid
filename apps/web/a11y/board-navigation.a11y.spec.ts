import { test, expect } from '@playwright/test';
import { SEEDED_BOARD } from './seeded-board';

/**
 * The way back from a task to the board (Roadmap UX-02b). The breadcrumb's link
 * to the board was relative to a route of two segments and led to
 * `/tasks/kanban`, a task that does not exist; and the filters of the board were
 * lost on the way.
 */
test.describe('the board and a task (Roadmap UX-02b)', () => {
  test('the breadcrumb leads back to the board', async ({ page }) => {
    await page.goto(`/projects/${SEEDED_BOARD.id}/kanban`);
    await page.locator('.card__title').first().click();
    const crumbs = page.getByRole('navigation', { name: 'Ruta de navegación' });
    await expect(crumbs).toBeVisible();

    await crumbs.getByRole('link', { name: 'Tablero' }).click();

    await expect(page).toHaveURL(new RegExp(`/projects/${SEEDED_BOARD.id}/kanban$`));
    await expect(page.getByRole('heading', { name: 'Kanban' })).toBeVisible();
  });

  test('the filters are in the address, and are still there after a task and back', async ({
    page,
  }) => {
    await page.goto(`/projects/${SEEDED_BOARD.id}/kanban`);
    await page.getByLabel('Buscar').fill(SEEDED_BOARD.searchWord);
    // Replaced, not pushed: typing is not a page to go back to.
    await expect(page).toHaveURL(new RegExp(`/kanban\\?q=${SEEDED_BOARD.searchWord}$`));

    await page.locator('.card__title').first().click();
    await page
      .getByRole('navigation', { name: 'Ruta de navegación' })
      .getByRole('link', { name: 'Tablero' })
      .click();

    await expect(page).toHaveURL(new RegExp(`/kanban\\?q=${SEEDED_BOARD.searchWord}$`));
    await expect(page.getByLabel('Buscar')).toHaveValue(SEEDED_BOARD.searchWord);
  });

  test('a board opened from its address has the filters it names', async ({ page }) => {
    await page.goto(`/projects/${SEEDED_BOARD.id}/kanban?q=zzz-nothing-matches`);

    await expect(page.getByLabel('Buscar')).toHaveValue('zzz-nothing-matches');
    await expect(page.getByText('Ninguna tarea coincide con estos filtros.')).toBeVisible();
  });
});
