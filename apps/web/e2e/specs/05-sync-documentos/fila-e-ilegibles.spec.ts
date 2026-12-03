import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, resetBeforeAll, uniqueSuffix, useRole } from '../../fixtures/test';
import { DEMO_DOCS, editDoc, newProjectFolder, readDoc } from '../../fixtures/docs';
import { ConflictsPage } from '../../pages/conflicts.page';
import { KanbanPage } from '../../pages/kanban.page';
import { MyProjectsPage } from '../../pages/my-projects.page';
import { Notifications } from '../../pages/notifications.page';
import { ProjectShell } from '../../pages/project-shell.page';
import { TaskDetailPage, seededTaskId } from '../../pages/task-detail.page';
import { PERSONAS, WEBSITE } from '../../personas/personas';

/**
 * Bloque 5 — Lo que la sincronización no puede aplicar sola: una fila que
 * desaparece del Roadmap sin entrada DONE en el Agentslog (BR-003: no se da por
 * terminada ni por borrada) y una entrada del Roadmap que no se puede leer
 * (el resto sincroniza igual y la ilegible queda informada).
 */
resetBeforeAll();
useRole('admin');

const WR6_ROW =
  '| WR-6 | Launch checklist | All launch checklist items verified | PENDIENTE | WR-4 |\n';

test('una fila que desaparece del Roadmap queda señalada, y "Restaurar la fila" la devuelve', async ({
  page,
}) => {
  const shell = new ProjectShell(page);
  const kanban = new KanbanPage(page);
  const conflicts = new ConflictsPage(page);

  await shell.goto(WEBSITE.id);
  await shell.syncNow();
  await test.step('Cuando la fila de WR-6 se borra del Roadmap y el OWNER sincroniza', async () => {
    editDoc(DEMO_DOCS.website, 'Roadmap.md', WR6_ROW, '');
    await shell.syncNow();
  });
  await test.step('Entonces la tarjeta de WR-6 sigue en el tablero y avisa que no tiene fila', async () => {
    await kanban.goto(WEBSITE.id);
    const card = kanban.card('WR-6');
    await expect(card).toContainText('Sin fila en el Roadmap');
    await expect(card.getByRole('link', { name: 'hay un conflicto abierto' })).toBeVisible();
  });
  await test.step('Y su detalle lo dice con un enlace a Conflictos', async () => {
    const detail = new TaskDetailPage(page);
    await detail.goto(WEBSITE.id, seededTaskId(WEBSITE.id, 'WR-6'));
    await expect(page.getByText('Sin fila en el Roadmap').first()).toBeVisible();
    await expect(detail.statusLine()).toContainText('Estado: PENDIENTE');
  });
  await test.step('Y Conflictos tiene "Fila desaparecida del Roadmap" con Restaurar', async () => {
    await conflicts.goto(WEBSITE.id);
    // The card names the task by its link only (the diff lists what PM Hub holds for the row).
    const card = conflicts.card('Fila desaparecida del Roadmap');
    await expect(card).toHaveCount(1);
    await expect(card.getByRole('link', { name: 'Tarea' })).toHaveAttribute('href', /task-wr-6/);
    await expect(
      card.getByRole('button', { name: 'Restaurar la fila en el Roadmap' }),
    ).toBeVisible();
    await conflicts.resolve(card, 'Restaurar la fila en el Roadmap');
    await expect(conflicts.empty).toBeVisible();
  });
  await test.step('Entonces la fila vuelve al Roadmap y la tarjeta deja de avisar', async () => {
    const restored = readDoc(DEMO_DOCS.website, 'Roadmap.md')
      .split('\n')
      .filter((line) => line.startsWith('| WR-6 |'));
    expect(restored).toHaveLength(1);
    expect(restored[0]).toContain('Launch checklist');
    await shell.syncNow();
    await kanban.goto(WEBSITE.id);
    await expect(kanban.card('WR-6')).toBeVisible();
    await expect(kanban.card('WR-6')).not.toContainText('Sin fila en el Roadmap');
  });
});

test('una entrada ilegible del Roadmap no frena al resto y queda informada en el header y en la campana de los miembros', async ({
  page,
  as,
}) => {
  const suffix = uniqueSuffix();
  const folderName = `yaml-${suffix}`;
  const name = `Roadmap YAML ${suffix}`;
  const folder = newProjectFolder(folderName);
  const entry = (id: string, title: string) =>
    [
      '',
      `### ${id} — Entry`,
      '',
      '```yaml',
      `id: ${id}`,
      'type: TASK',
      `title: ${title}`,
      'status: READY',
      '```',
    ].join('\n');

  await test.step('Dado un proyecto cuyo Roadmap (formato YAML por entrada) tiene una entrada con un ": " sin comillas', async () => {
    writeFileSync(
      path.join(folder, 'Roadmap.md'),
      [
        '# Roadmap',
        '',
        '## Plan',
        entry('ENT-1', 'Readable entry'),
        entry('ENT-2', 'Broken: unquoted colon'),
        entry('ENT-3', 'Another readable entry'),
        '',
      ].join('\n'),
    );
    writeFileSync(path.join(folder, 'Agentslog.md'), '# Agents log\n\n## Entries\n');
    const projects = new MyProjectsPage(page);
    await projects.goto();
    await projects.create({ name, folderPath: ['projects', folderName] });
    await projects.row(name).getByRole('link', { name }).click();
  });
  const shell = new ProjectShell(page);
  const pm = await as('pm');
  const pmBell = new Notifications(pm);
  await test.step('Y la PM es miembro y tiene PM Hub abierto', async () => {
    await expect(shell.title).toHaveText(name);
    await shell.addMember(PERSONAS.pm.displayName, 'PROJECT_MANAGER');
    await pm.goto('/dashboard');
    await expect(pmBell.bell).toBeVisible();
  });
  await test.step('Cuando el OWNER sincroniza', async () => {
    await shell.syncNow();
  });
  await test.step('Entonces el header dice qué entrada no pudo leer, y en qué línea', async () => {
    await expect(shell.syncEntryErrors).toContainText(
      'La sincronización no pudo leer 1 entrada del Roadmap',
    );
    await expect(shell.syncEntryErrors.getByRole('listitem')).toHaveCount(1);
    await expect(shell.syncEntryErrors.getByRole('listitem')).toContainText(/ENT-2 \(línea \d+\)/);
  });
  await test.step('Y las entradas legibles están en el tablero, y la ilegible no', async () => {
    const kanban = new KanbanPage(page);
    // Opened from the address: the sync ran from the project's settings page.
    await kanban.goto(new URL(page.url()).pathname.split('/')[2]);
    await expect(kanban.card('ENT-1')).toContainText('Readable entry');
    await expect(kanban.card('ENT-3')).toContainText('Another readable entry');
    await expect(kanban.card('ENT-2')).toHaveCount(0);
  });
  await test.step('Y a la PM le llega el aviso a la campana sin recargar (a quien sincronizó no: lo ve en el header)', async () => {
    await expect(pmBell.bell).toHaveText(/Notificaciones\s*[1-9]/);
    await pmBell.open();
    await expect(
      pmBell.item('La sincronización no pudo leer 1 entrada del Roadmap: ENT-2'),
    ).toBeVisible();
  });
});

test('una sincronización que falla se avisa en el header y en la campana de los miembros', async ({
  page,
  as,
}) => {
  const suffix = uniqueSuffix();
  const folderName = `roto-${suffix}`;
  const name = `Roadmap roto ${suffix}`;
  const folder = newProjectFolder(folderName);
  await test.step('Dado un proyecto cuyo Roadmap tiene un bloque yaml sin cerrar (nada se puede leer)', async () => {
    writeFileSync(
      path.join(folder, 'Roadmap.md'),
      [
        '# Roadmap',
        '',
        '## Plan',
        '',
        '### ENT-1 — Entry',
        '',
        '```yaml',
        'id: ENT-1',
        'type: TASK',
        'title: Never closed',
        'status: READY',
        '',
      ].join('\n'),
    );
    writeFileSync(path.join(folder, 'Agentslog.md'), '# Agents log\n\n## Entries\n');
    const projects = new MyProjectsPage(page);
    await projects.goto();
    await projects.create({ name, folderPath: ['projects', folderName] });
    await projects.row(name).getByRole('link', { name }).click();
  });
  const shell = new ProjectShell(page);
  const pm = await as('pm');
  const pmBell = new Notifications(pm);
  await test.step('Y la PM es miembro y tiene PM Hub abierto', async () => {
    await expect(shell.title).toHaveText(name);
    await shell.addMember(PERSONAS.pm.displayName, 'PROJECT_MANAGER');
    await pm.goto('/dashboard');
    await expect(pmBell.bell).toBeVisible();
  });
  await test.step('Cuando el OWNER sincroniza, el header dice que no se pudo', async () => {
    await shell.syncNow();
    await expect(
      page
        .getByRole('alert')
        .filter({ hasText: /No se pudo sincronizar|La última sincronización falló/ })
        .first(),
    ).toBeVisible();
  });
  await test.step('Y a la PM le llega "Falló la sincronización" a la campana sin recargar', async () => {
    await expect(pmBell.bell).toHaveText(/Notificaciones\s*[1-9]/);
    await pmBell.open();
    await expect(pmBell.item(/Falló la sincronización/)).toBeVisible();
  });
});
