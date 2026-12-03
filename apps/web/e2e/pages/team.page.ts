import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The Team page (`/team`): people and AI agents of the instance. Every write
 * needs the global `actors.manage`; without it the page is read only.
 *
 * Missing hooks (reported in docs/qa/reporte.md): the add and edit forms have no
 * accessible name and repeat their labels (`Nombre`, `Proveedor`, `Rol`), so
 * each one is scoped by its heading.
 */
export class TeamPage {
  readonly heading: Locator;
  readonly peopleTable: Locator;
  readonly agentsTable: Locator;
  readonly addPersonForm: Locator;
  readonly addAgentForm: Locator;
  readonly editSection: Locator;
  readonly search: Locator;
  readonly pageError: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Equipo', exact: true, level: 1 });
    this.peopleTable = page.getByRole('table', { name: 'Personas' });
    this.agentsTable = page.getByRole('table', { name: 'Agentes IA' });
    this.addPersonForm = page.locator('form', {
      has: page.getByRole('heading', { name: 'Agregar una persona' }),
    });
    this.addAgentForm = page.locator('form', {
      has: page.getByRole('heading', { name: 'Agregar un agente IA' }),
    });
    this.editSection = page.locator('section', {
      has: page.getByRole('heading', { name: /^Editar a / }),
    });
    this.search = page.getByRole('search', { name: 'Buscar en el equipo' }).getByLabel('Buscar');
    this.pageError = page.getByRole('alert');
  }

  async goto(): Promise<void> {
    await this.page.goto('/team');
    await expect(this.heading).toBeVisible();
    await expect(this.peopleTable).toBeVisible();
  }

  personRow(name: string | RegExp): Locator {
    return this.peopleTable.getByRole('row').filter({ hasText: name });
  }

  agentRow(name: string | RegExp): Locator {
    return this.agentsTable.getByRole('row').filter({ hasText: name });
  }

  async addPerson(person: { name: string; email: string; password: string }): Promise<void> {
    await this.addPersonForm.getByLabel('Nombre').fill(person.name);
    await this.addPersonForm.getByLabel('Email').fill(person.email);
    await this.addPersonForm.getByLabel('Contraseña inicial').fill(person.password);
    await this.addPersonForm.getByRole('button', { name: 'Agregar persona' }).click();
    await expect(this.personRow(person.name)).toBeVisible();
  }

  async addAgent(agent: {
    name: string;
    provider: string;
    ledgerName?: string;
    role?: 'Desarrollo' | 'Revisión (QA)' | 'Desarrollo y revisión';
  }): Promise<void> {
    await this.addAgentForm.getByLabel('Nombre', { exact: true }).fill(agent.name);
    await this.addAgentForm.getByLabel('Proveedor').fill(agent.provider);
    if (agent.ledgerName) {
      await this.addAgentForm.getByLabel('Nombre en el registro').fill(agent.ledgerName);
    }
    if (agent.role) {
      await this.addAgentForm.getByRole('combobox', { name: 'Rol' }).click();
      await this.page.getByRole('option', { name: agent.role, exact: true }).click();
    }
    await this.addAgentForm.getByRole('button', { name: 'Agregar agente' }).click();
    await expect(this.agentRow(agent.name)).toBeVisible();
  }

  /** Ticks "Mostrar inactivos (n)", shown only when at least one actor is inactive. */
  showInactive(): Locator {
    return this.page.getByRole('checkbox', { name: /Mostrar inactivos/ });
  }
}

/** Deactivates or reactivates the actor of a row (immediate, no confirmation). */
export async function setActive(row: Locator, active: boolean): Promise<void> {
  await row.getByRole('button', { name: active ? 'Activar' : 'Desactivar', exact: true }).click();
}
