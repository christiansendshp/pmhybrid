import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The bell of the app shell. Its name carries the unread count
 * ("Notificaciones 2"); a server push over the WebSocket makes the shell
 * fetch the notifications again, so a page left open shows the new count
 * without a reload.
 */
export class Notifications {
  readonly bell: Locator;
  readonly panel: Locator;

  constructor(private readonly page: Page) {
    this.bell = page.getByRole('button', { name: /^Notificaciones/ });
    this.panel = page.getByRole('region', { name: 'Notificaciones' });
  }

  async unread(): Promise<number> {
    const name = (await this.bell.textContent()) ?? '';
    const match = name.match(/(\d+)/);
    return match ? Number(match[1]) : 0;
  }

  async open(): Promise<void> {
    if ((await this.bell.getAttribute('aria-expanded')) !== 'true') await this.bell.click();
    await expect(this.panel).toBeVisible();
  }

  item(text: string | RegExp): Locator {
    return this.panel.getByRole('listitem').filter({ hasText: text });
  }
}
