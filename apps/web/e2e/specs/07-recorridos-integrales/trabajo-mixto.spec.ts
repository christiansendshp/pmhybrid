import { test, expect, expectBug, resetBeforeAll, uniqueSuffix } from '../../fixtures/test';
import { DEMO_DOCS, readDoc, writeDoc, ledgerEntry } from '../../fixtures/docs';
import { createAndAssign } from '../../fixtures/flows';
import { ConflictsPage } from '../../pages/conflicts.page';
import { KanbanPage } from '../../pages/kanban.page';
import { ProjectShell } from '../../pages/project-shell.page';
import { TaskDetailPage, seededTaskId } from '../../pages/task-detail.page';
import { MOBILE, PERSONAS } from '../../personas/personas';
import type { Page } from '@playwright/test';

/**
 * Bloque 7 — "Trabajo mixto humano + agente" en Mobile App. El agente (Codex)
 * trabaja como lo hace con la skill: cambia el Estado de su fila del Roadmap y
 * agrega entradas al Agentslog. La PM trabaja en la UI. Las dos cosas se
 * encuentran al sincronizar.
 */
resetBeforeAll();

/** Replaces one cell value inside the Roadmap row of `externalId` (the agent's own edit). */
function editRow(externalId: string, from: string, to: string) {
  const text = readDoc(DEMO_DOCS.mobile, 'Roadmap.md');
  const lines = text.split('\n');
  const index = lines.findIndex((line) => line.startsWith(`| ${externalId} |`));
  if (index < 0) throw new Error(`No row ${externalId} in the Roadmap copy`);
  if (!lines[index].includes(from))
    throw new Error(`Row ${externalId} has no "${from}": ${lines[index]}`);
  lines[index] = lines[index].replace(from, to);
  writeDoc(DEMO_DOCS.mobile, 'Roadmap.md', lines.join('\n'));
}

/**
 * Sets the Status cell of a row of the Active work table (`| ID | Outcome |
 * Acceptance check | Status | Owner | Depends on |`), whatever it held: the
 * row may lag behind PM Hub (an assignment does not write ASIGNADA, only the
 * owner; docs/synchronization.md step 3).
 */
function setStatusCell(externalId: string, status: string) {
  const lines = readDoc(DEMO_DOCS.mobile, 'Roadmap.md').split('\n');
  const index = lines.findIndex((line) => line.startsWith(`| ${externalId} |`));
  if (index < 0) throw new Error(`No row ${externalId} in the Roadmap copy`);
  const cells = lines[index].split(' | ');
  cells[3] = status;
  lines[index] = cells.join(' | ');
  writeDoc(DEMO_DOCS.mobile, 'Roadmap.md', lines.join('\n'));
}

function appendLedger(externalId: string, word: string, summary: string) {
  const text = readDoc(DEMO_DOCS.mobile, 'Agentslog.md').replace(/\s*$/, '');
  const entry = ledgerEntry({
    at: new Date().toISOString(),
    agent: 'Codex',
    id: externalId,
    word,
    summary,
  });
  writeDoc(DEMO_DOCS.mobile, 'Agentslog.md', `${text}\n\n${entry}\n`);
}

async function externalIdOf(page: Page): Promise<string> {
  const text = (await page.locator('main p.task-id').textContent())?.trim() ?? '';
  expect(text).toMatch(/^PMH-\d+$/);
  return text;
}

test('Trabajo mixto: el agente avanza por los documentos, la PM por la UI, y la sincronización, el write-back y los conflictos los juntan', async ({
  as,
}) => {
  test.setTimeout(240_000);
  const pm = await as('pm');
  const shell = new ProjectShell(pm);
  const board = new KanbanPage(pm);
  const detail = new TaskDetailPage(pm);
  const suffix = uniqueSuffix();
  const title = `Crash reporting ${suffix}`;
  const agentTitle = `Crash reporting with Sentry ${suffix}`;
  const pmTitle = `Crash reporting (PM) ${suffix}`;
  let externalId = '';

  await test.step('Dada una tarea de Mobile App que la PM asigna al agente Codex, y una sincronización', async () => {
    await createAndAssign(pm, MOBILE.id, title, 'Codex');
    externalId = await externalIdOf(pm);
    await shell.syncNow();
  });
  await test.step('Cuando el agente la toma en los documentos (fila EN_DESARROLLO, Agentslog IN_PROGRESS)', async () => {
    setStatusCell(externalId, 'EN_DESARROLLO');
    appendLedger(externalId, 'IN_PROGRESS', `Started: ${title}`);
  });
  await test.step('Y la PM, en la UI, cambia el criterio de aceptación de MA-1', async () => {
    await detail.goto(MOBILE.id, seededTaskId(MOBILE.id, 'MA-1'));
    await detail.edit(async (form) => {
      await form
        .getByLabel('Criterio de aceptación')
        .fill(`OpenAPI spec reviewed by the PM ${suffix}`);
    });
  });
  await test.step('Entonces el write-back ya dejó el criterio de la PM en la fila de MA-1', async () => {
    const row = readDoc(DEMO_DOCS.mobile, 'Roadmap.md')
      .split('\n')
      .find((l) => l.startsWith('| MA-1 |'));
    expect(row).toContain(`OpenAPI spec reviewed by the PM ${suffix}`);
  });
  await test.step('Cuando la PM sincroniza, el paso del agente choca con la asignación hecha en la app (BUG-29) y la PM se queda con el del documento', async () => {
    await shell.goto(MOBILE.id);
    await shell.syncNow();
    const conflicts = new ConflictsPage(pm);
    await conflicts.goto(MOBILE.id);
    const card = conflicts.card('Edición simultánea', 'EN_DESARROLLO');
    const status = conflicts.diffRow(card, 'Estado');
    await expect(status).toContainText('ASIGNADA');
    await expect(status).toContainText('EN_DESARROLLO');
    await conflicts.resolve(card, 'Conservar versión del documento');
  });
  await test.step('Entonces la tarea del agente queda EN DESARROLLO, en su carril y con su actividad', async () => {
    await board.goto(MOBILE.id);
    await expect(board.cardIn('EN_DESARROLLO', externalId)).toBeVisible();
    await board.goto(MOBILE.id, 'agents');
    const codex = pm.getByRole('region', { name: /^Codex Agente IA/ });
    await expect(codex.getByRole('link', { name: new RegExp(`${externalId} `) })).toBeVisible();
    await board.goto(MOBILE.id);
    await board.openCard(externalId);
    await expect(detail.section('Actividad de agentes')).toContainText('Codex');
    await expect(detail.section('Actividad de agentes')).toContainText('En curso');
  });
  await test.step('Cuando el agente y la PM cambian el mismo título, la sincronización levanta un conflicto', async () => {
    editRow(externalId, `| ${title} |`, `| ${agentTitle} |`);
    await detail.edit(async (form) => {
      await form.getByLabel('Título').fill(pmTitle);
    });
    await shell.goto(MOBILE.id);
    await shell.syncNow();
  });
  await test.step('Y la PM lo resuelve conservando el título del agente', async () => {
    const conflicts = new ConflictsPage(pm);
    await conflicts.goto(MOBILE.id);
    const card = conflicts.card('Edición simultánea', agentTitle);
    await expect(conflicts.diffRow(card, 'Resultado (título)')).toContainText(pmTitle);
    await conflicts.resolve(card, 'Conservar versión del documento');
  });
  await test.step('Cuando el agente termina (fila TERMINADA, Agentslog DONE) y se sincroniza, la tarea queda TERMINADA', async () => {
    setStatusCell(externalId, 'TERMINADA');
    appendLedger(externalId, 'DONE', `Completed: ${agentTitle}`);
    await shell.goto(MOBILE.id);
    await shell.syncNow();
    // BUG-29: the status kept from the document counts as PM Hub's own edit, so the agent's next
    // status change conflicts again; the PM keeps the document's version once more.
    const conflicts = new ConflictsPage(pm);
    await conflicts.goto(MOBILE.id);
    const card = conflicts.card('Edición simultánea', 'TERMINADA');
    await expect(conflicts.diffRow(card, 'Estado')).toContainText('EN_DESARROLLO');
    await conflicts.resolve(card, 'Conservar versión del documento');
    await board.goto(MOBILE.id);
    await expect(board.cardIn('TERMINADA', externalId)).toContainText(agentTitle);
  });
  await test.step('La auditoría distingue lo que hizo la PM en la app de lo que vino del documento del agente', async () => {
    await pm.goto(`/projects/${MOBILE.id}/audit`);
    const rows = pm.locator('table.audit-table tbody tr');
    await expect(
      rows
        .filter({ hasText: `${PERSONAS.pm.displayName} (Humano)` })
        .filter({ hasText: 'Aplicación' })
        .first(),
    ).toBeVisible();
    // What came from the documents carries origin "Roadmap" and no person. (The agent's own status
    // moves reached PM Hub through the conflicts above, so they read as the PM's: BUG-29.)
    await expect(
      rows
        .filter({ hasText: 'Roadmap' })
        .filter({ hasText: 'Campo actualizado desde el Roadmap' })
        .first(),
    ).toBeVisible();
    // A sync, a conflict and its resolution say their fields in Spanish (BUG-30).
    await expect(rows.filter({ hasText: 'Tareas creadas' }).first()).toContainText('Disparador');
    await expect(rows.filter({ hasText: 'Conflicto resuelto' }).first()).toContainText(
      'Resolución',
    );
    await expect(pm.locator('table.audit-table')).not.toContainText(
      /Tasks created|Conflict id|Strategy|Applied|Deferred|Trigger/,
    );
  });
});

test('el agente toma por los documentos una tarea asignada en la app, sin conflicto', async ({
  as,
}) => {
  const pm = await as('pm');
  const shell = new ProjectShell(pm);
  const board = new KanbanPage(pm);
  const title = `Deep links ${uniqueSuffix()}`;
  await createAndAssign(pm, MOBILE.id, title, 'Codex');
  const externalId = await externalIdOf(pm);
  await shell.syncNow();
  setStatusCell(externalId, 'EN_DESARROLLO');
  appendLedger(externalId, 'IN_PROGRESS', `Started: ${title}`);
  await shell.syncNow();
  const syncLine = pm.getByRole('status').filter({ hasText: 'Última sincronización' });
  await expect(syncLine).toContainText('conflictos');
  await expectBug(
    'BUG-29',
    'el paso del agente choca con la asignación hecha en la app',
    async () => {
      await expect(syncLine).toContainText('0 conflictos', { timeout: 2_000 });
    },
  );
});
