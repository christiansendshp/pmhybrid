import { test, expect, resetBeforeAll, useRole } from '../../fixtures/test';
import { ProjectShell } from '../../pages/project-shell.page';
import { WEBSITE } from '../../personas/personas';

/**
 * Bloque 6 — Documentos: lo que hay en el disco, con búsqueda resaltada y
 * navegación por secciones (los encabezados del documento).
 */
resetBeforeAll();
useRole('pm');

test.beforeEach(async ({ page }) => {
  const shell = new ProjectShell(page);
  await shell.goto(WEBSITE.id, 'documents');
  await expect(page.getByRole('heading', { name: 'Documentos', level: 2 })).toBeVisible();
});

test('buscar en el Roadmap resalta cada coincidencia y cuenta las líneas', async ({ page }) => {
  const content = page.getByRole('region', { name: 'Contenido del documento' });
  await expect(content).toContainText('Launch checklist');
  await page.getByLabel('Buscar en este documento').fill('checklist');
  await expect(page.getByRole('status').filter({ hasText: /coincident/ })).toHaveText(
    '1 línea coincidente',
  );
  await expect(content.locator('mark')).toHaveCount(2);
  await expect(content.locator('mark').first()).toHaveText(/checklist/i);
});

test('la navegación por secciones lleva a cada encabezado sin salir de la página', async ({
  page,
}) => {
  const sections = page.getByRole('navigation', { name: 'Secciones', exact: true });
  for (const heading of ['Active work', 'Near term', 'Blocked']) {
    await expect(sections.getByRole('link', { name: heading })).toBeVisible();
  }
  await expect(page.locator('#doc-line-blocked')).toHaveCount(1);
  await sections.getByRole('link', { name: 'Blocked' }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${WEBSITE.id}/documents`), {
    timeout: 2_000,
  });
  await expect(page.locator('#doc-line-blocked')).toBeInViewport({ timeout: 2_000 });
  await expect(page.locator('#doc-line-blocked')).toBeFocused();
});
