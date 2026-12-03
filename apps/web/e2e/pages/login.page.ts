import { expect, type Page } from '@playwright/test';

/** The sign-in page (`/login`). */
export class LoginPage {
  constructor(private readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/login');
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.page.getByLabel('Email').fill(email);
    await this.page.getByLabel('Contraseña').fill(password);
    await this.page.getByRole('button', { name: 'Iniciar sesión' }).click();
  }

  /** Signs in and waits for the dashboard, the page every sign-in lands on. */
  async signInAndWait(email: string, password: string): Promise<void> {
    await this.goto();
    await this.signIn(email, password);
    await expect(this.page.getByRole('heading', { name: 'Panel' })).toBeVisible();
  }
}
