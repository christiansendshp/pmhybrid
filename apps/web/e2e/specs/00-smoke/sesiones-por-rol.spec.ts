import { test, expect, resetBeforeAll, useRole } from '../../fixtures/test';
import { KanbanPage } from '../../pages/kanban.page';
import { MOBILE, PERSONAS, SELF, WEBSITE } from '../../personas/personas';

/**
 * Humo de la suite (Roadmap TEST-02b): cada sesión guardada por el setup abre
 * PM Hub como su rol y ve lo que su rol debe ver. Solo lee: no cambia datos.
 *
 * Empieza con el mismo reset que usa cada spec (con la API levantada y las
 * sesiones ya guardadas), así que también prueba que ese reset deja las
 * sesiones y los roles de cada persona en pie.
 */
resetBeforeAll();

const myProjects = (page: import('@playwright/test').Page) =>
  page.getByRole('table', { name: 'Mis proyectos' });

test.describe('ADMIN (Demo Human)', () => {
  useRole('admin');

  test('ve la administración global y los tres proyectos', async ({ page }) => {
    await test.step('Dado el ADMIN con sesión, cuando abre el panel, entonces la navegación incluye Configuración', async () => {
      await page.goto('/dashboard');
      await expect(page.getByRole('heading', { name: 'Panel', level: 1 })).toBeVisible();
      await expect(
        page
          .getByRole('navigation', { name: 'Navegación principal' })
          .getByRole('link', { name: 'Configuración' }),
      ).toBeVisible();
    });
    await test.step('Cuando abre Mis proyectos, entonces lista los tres proyectos sembrados', async () => {
      await page.goto('/projects');
      for (const project of [WEBSITE, MOBILE, SELF]) {
        await expect(myProjects(page).getByRole('link', { name: project.name })).toBeVisible();
      }
    });
    await test.step('Cuando abre Equipo, entonces puede agregar personas', async () => {
      await page.goto('/team');
      await expect(page.getByRole('heading', { name: 'Agregar una persona' })).toBeVisible();
    });
  });
});

test.describe('PROJECT_MANAGER (Paula Gestora)', () => {
  useRole('pm');

  test('ve solo sus dos proyectos y puede crear tareas', async ({ page }) => {
    await page.goto('/projects');
    await expect(myProjects(page).getByRole('link', { name: WEBSITE.name })).toBeVisible();
    await expect(myProjects(page).getByRole('link', { name: MOBILE.name })).toBeVisible();
    await expect(myProjects(page).getByRole('link', { name: SELF.name })).toHaveCount(0);

    const kanban = new KanbanPage(page);
    await kanban.goto(WEBSITE.id);
    await expect(kanban.newTaskButton).toBeVisible();
    await expect(page.getByText(PERSONAS.pm.displayName).first()).toBeVisible();
  });
});

test.describe('DEVELOPER (Diego Desarrollo)', () => {
  useRole('dev');

  test('crea tareas pero no ve Aprobar ni Rechazar en revisión', async ({ page }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(MOBILE.id);
    await expect(kanban.newTaskButton).toBeVisible();

    await kanban.goto(MOBILE.id, 'review');
    await expect(page.getByRole('link', { name: 'Implement payments' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprobar' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Rechazar' })).toHaveCount(0);
  });
});

test.describe('QA (Quimey Calidad)', () => {
  useRole('qa');

  test('ve la cola de revisión con Aprobar y Rechazar', async ({ page }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(MOBILE.id, 'review');
    const item = page.locator('.review-item').filter({ hasText: 'Implement payments' });
    await expect(item).toBeVisible();
    await expect(item.getByRole('button', { name: 'Aprobar' })).toBeVisible();
    await expect(item.getByRole('button', { name: 'Rechazar' })).toBeVisible();
  });
});

test.describe('VIEWER (Valeria Lectora)', () => {
  useRole('viewer');

  test('ve el tablero sin el botón Nueva tarea', async ({ page }) => {
    const kanban = new KanbanPage(page);
    await kanban.goto(WEBSITE.id);
    await expect(kanban.card('WR-3')).toBeVisible();
    await expect(kanban.newTaskButton).toHaveCount(0);
  });
});

test.describe('Miembro de otro proyecto (Oscar Externo)', () => {
  useRole('outsider');

  test('no ve Website Relaunch ni puede abrirlo por URL', async ({ page }) => {
    await page.goto('/projects');
    await expect(myProjects(page).getByRole('link', { name: MOBILE.name })).toBeVisible();
    await expect(myProjects(page).getByRole('link', { name: WEBSITE.name })).toHaveCount(0);

    await page.goto(`/projects/${WEBSITE.id}/kanban`);
    await expect(page).toHaveURL(/\/projects$/);
    await expect(page.getByRole('heading', { name: 'Mis proyectos', level: 1 })).toBeVisible();
  });
});
