import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Picks an option of an Angular Material select named `name` inside `scope`.
 * An empty outlined field draws its label over the control, and that label
 * takes the pointer: a person clicking there opens the list (the form field
 * forwards the click), but Playwright's hit test sees another element.
 * Clicking the form field itself is what the person does.
 */
export async function pickOption(
  page: Page,
  scope: Locator,
  name: string,
  option: string,
): Promise<void> {
  const field = scope
    .locator('mat-form-field')
    .filter({ has: page.getByRole('combobox', { name, exact: true }) });
  await field.first().click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
}
