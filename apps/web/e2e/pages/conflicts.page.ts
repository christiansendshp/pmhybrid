import { expect, type Locator, type Page } from '@playwright/test';

export type ConflictKind =
  | 'Edición simultánea'
  | 'Fila desaparecida del Roadmap'
  | 'Colisión al escribir en el documento'
  | 'Estado no reconocido'
  | 'Aprobación de QA pendiente';

/**
 * A project's conflicts (`/projects/:id/conflicts`). Each conflict is a card
 * (a section with no accessible name, found by its kind heading and its text)
 * with a field-by-field diff `Campo | App (local) | Documento (externo)` and the
 * resolutions its kind allows, for holders of `conflict.resolve`.
 */
export class ConflictsPage {
  readonly empty: Locator;
  readonly alert: Locator;

  constructor(readonly page: Page) {
    this.empty = page.getByText('No hay conflictos abiertos.');
    this.alert = page.locator('main').getByRole('alert');
  }

  async goto(projectId: string): Promise<void> {
    const permissions = this.page.waitForResponse(
      (r) => r.url().includes(`/projects/${projectId}/roles/my-permissions`) && r.ok(),
    );
    await this.page.goto(`/projects/${projectId}/conflicts`);
    await permissions;
    await expect(this.page.getByRole('heading', { name: 'Conflictos', level: 2 })).toBeVisible();
  }

  card(kind: ConflictKind, text?: string): Locator {
    let card = this.page
      .locator('section.conflict-card')
      .filter({ has: this.page.getByRole('heading', { name: kind, level: 3 }) });
    if (text) card = card.filter({ hasText: text });
    return card;
  }

  /** The diff row of a field (its row header is the field's label, e.g. "Resultado (título)"). */
  diffRow(card: Locator, field: string): Locator {
    return card.getByRole('row').filter({ has: this.page.getByRole('rowheader', { name: field }) });
  }

  async resolve(card: Locator, button: string): Promise<void> {
    await card.getByRole('button', { name: button }).click();
    await expect(card).toHaveCount(0);
  }
}
