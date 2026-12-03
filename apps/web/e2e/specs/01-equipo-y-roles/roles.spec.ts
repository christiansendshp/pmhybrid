import { test, expect, resetBeforeAll, useRole } from '../../fixtures/test';
import { KanbanPage } from '../../pages/kanban.page';
import { RolesPage } from '../../pages/roles.page';
import { WEBSITE } from '../../personas/personas';

/**
 * Bloque 1 — Catálogo de roles. Lo edita solo quien tiene `roles.manage`
 * (ADMIN global), y el cambio se ve en lo que puede hacer quien tiene ese rol
 * en cualquier proyecto. El reset del próximo spec devuelve el catálogo a los
 * valores sembrados aunque un test falle a mitad de camino.
 */
resetBeforeAll();

test.describe('Roles sin roles.manage', () => {
  useRole('dev');

  test('un DEVELOPER ve el catálogo de roles y el equipo en solo lectura', async ({ page }) => {
    const roles = new RolesPage(page);
    await test.step('Cuando abre Roles, entonces ve cada rol con sus permisos y ningún Editar', async () => {
      await roles.goto();
      await expect(roles.row('DEVELOPER')).toContainText('task.write');
      await expect(roles.table.getByRole('button', { name: 'Editar' })).toHaveCount(0);
    });
    await test.step('Cuando abre Equipo, entonces no puede agregar ni desactivar a nadie', async () => {
      await page.goto('/team');
      await expect(page.getByRole('table', { name: 'Personas' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Agregar una persona' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Agregar un agente IA' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Desactivar', exact: true })).toHaveCount(0);
    });
  });
});

test.describe('Roles editados por el ADMIN', () => {
  useRole('admin');

  test('quitar task.write a DEVELOPER le saca "Nueva tarea" al desarrollador, y devolverlo se lo devuelve', async ({
    page,
    as,
  }) => {
    const roles = new RolesPage(page);
    const dev = new KanbanPage(await as('dev'));

    await test.step('Dado que el DEVELOPER puede crear tareas en Website Relaunch', async () => {
      await dev.goto(WEBSITE.id);
      await expect(dev.newTaskButton).toBeVisible();
    });
    await test.step('Cuando el ADMIN quita task.write al rol DEVELOPER en Roles', async () => {
      await roles.goto();
      await roles.setPermission('DEVELOPER', 'task.write', false);
    });
    await test.step('Entonces el DEVELOPER ya no ve "Nueva tarea"', async () => {
      await dev.goto(WEBSITE.id);
      await expect(dev.card('WR-3')).toBeVisible();
      await expect(dev.newTaskButton).toHaveCount(0);
    });
    await test.step('Cuando el ADMIN se lo devuelve, entonces vuelve a verlo', async () => {
      await roles.setPermission('DEVELOPER', 'task.write', true);
      await dev.goto(WEBSITE.id);
      await expect(dev.newTaskButton).toBeVisible();
    });
  });

  test('dar task.qa.approve a DEVELOPER le muestra "Aprobar" en la cola de revisión', async ({
    page,
    as,
  }) => {
    const roles = new RolesPage(page);
    const devPage = await as('dev');
    const dev = new KanbanPage(devPage);
    const item = devPage.locator('.review-item').filter({ hasText: 'Implement payments' });

    await dev.goto('demo-mobile-app', 'review');
    await expect(item).toBeVisible();
    await expect(item.getByRole('button', { name: 'Aprobar' })).toHaveCount(0);

    await roles.goto();
    await roles.setPermission('DEVELOPER', 'task.qa.approve', true);

    await dev.goto('demo-mobile-app', 'review');
    await expect(item.getByRole('button', { name: 'Aprobar' })).toBeVisible();

    await roles.setPermission('DEVELOPER', 'task.qa.approve', false);
  });

  test('el catálogo no deja sin nadie que pueda administrar roles', async ({ page }) => {
    const roles = new RolesPage(page);
    await roles.goto();
    await test.step('Cuando el ADMIN intenta quitar roles.manage al rol ADMIN', async () => {
      await roles.edit('ADMIN');
      await roles.permission('roles.manage').uncheck();
      await roles.save();
    });
    await test.step('Entonces el cambio se rechaza con un aviso y ADMIN conserva roles.manage', async () => {
      await expect(roles.alert).toBeVisible();
      await expect(roles.alert).toContainText('nadie podría gestionar los roles');
      await page.reload();
      await expect(roles.row('ADMIN')).toContainText('roles.manage');
    });
  });
});
