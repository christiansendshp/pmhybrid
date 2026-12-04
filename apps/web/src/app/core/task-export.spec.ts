import { describe, expect, it, vi } from 'vitest';
import { groupCards } from './board.js';
import { EMPTY_HIERARCHY, type ProjectHierarchy } from './hierarchy.service.js';
import {
  EXPORT_PAGE_SIZE,
  asTheBoardReads,
  csvField,
  everyTableTask,
  tasksCsv,
  tasksFileName,
} from './task-export.js';
import type { TaskCard, TaskTablePage } from './tasks.service.js';

function card(overrides: Partial<TaskCard> = {}): TaskCard {
  return {
    id: 't1',
    projectId: 'p1',
    externalId: 'PMH-1',
    title: 'Build API',
    description: null,
    status: 'EN_DESARROLLO',
    phaseId: 'ph1',
    epicId: 'ep1',
    templateId: null,
    parentTaskId: null,
    assigneeActorId: 'codex',
    priority: 'HIGH',
    entryType: null,
    progressPercent: null,
    acceptanceCriteria: 'Endpoints documented',
    startDate: null,
    estimatedDate: '2026-12-20T00:00:00.000Z',
    dueDate: '2026-12-31T00:00:00.000Z',
    completedAt: null,
    statusChangedAt: '2026-10-01T23:30:00.000Z',
    instantClose: false,
    deletedAt: null,
    removalCause: null,
    ledgerStage: null,
    ledgerNote: null,
    reviewerActorId: 'ana',
    reviewRequestedAt: null,
    roadmapTable: 'BLOCKED',
    blockedReason: 'Waiting on credentials',
    blockedSince: null,
    createdAt: '2026-09-15T09:00:00.000Z',
    updatedAt: '2026-10-02T08:05:00.000Z',
    assignee: { id: 'codex', displayName: 'Codex', kind: 'AI_AGENT', model: 'Claude Sonnet 5.5' },
    reviewer: { id: 'ana', displayName: 'Ana García', kind: 'HUMAN' },
    computedProgress: 45.5,
    subtaskCounts: { total: 0, done: 0 },
    dependencyCounts: { total: 0, open: 0 },
    ...overrides,
  };
}

/** A task with nothing but what every task has. */
const bare = (overrides: Partial<TaskCard> = {}) =>
  card({
    externalId: null,
    priority: null,
    assignee: null,
    reviewer: null,
    phaseId: null,
    epicId: null,
    roadmapTable: 'ACTIVE',
    blockedReason: null,
    dueDate: null,
    estimatedDate: null,
    computedProgress: 0,
    ...overrides,
  });

const HIERARCHY: ProjectHierarchy = {
  phases: [
    { id: 'ph1', projectId: 'p1', name: 'Build', order: 1, description: null, status: null },
  ],
  epics: [
    {
      id: 'ep1',
      projectId: 'p1',
      phaseId: 'ph1',
      name: 'Public API',
      order: 1,
      description: null,
      status: null,
    },
  ],
  templates: [],
};

const linesOf = (csv: string) => csv.slice(1).split('\r\n');

describe('the tasks as a CSV file (Roadmap TASK-53)', () => {
  it('starts with a UTF-8 mark and a header, and ends every row with CRLF', () => {
    const csv = tasksCsv([], HIERARCHY, 'UTC');

    expect(csv).toBe(
      '﻿ID;Título;Estado;Prioridad;Responsable;Tipo de responsable;Modelo;Revisor;Fase;Épica;' +
        'Avance (%);Bloqueada;Motivo del bloqueo;Vence;Fecha estimada;En la etapa desde;Actualizada\r\n',
    );
  });

  it('writes a task in words, with whole progress and dates a spreadsheet reads', () => {
    const row = linesOf(tasksCsv([card()], HIERARCHY, 'UTC'))[1];

    expect(row).toBe(
      'PMH-1;Build API;EN DESARROLLO;Alta;Codex;Agente IA;Claude Sonnet 5.5;Ana García;Build;' +
        'Public API;46;Sí;Waiting on credentials;2026-12-31;2026-12-20;2026-10-01 23:30;2026-10-02 08:05',
    );
  });

  it('writes a removed task as ELIMINADA, whatever status it was in (Roadmap GAP-77)', () => {
    const removed = card({ deletedAt: '2026-12-04T12:00:00.000Z', removalCause: 'ROADMAP' });

    const row = linesOf(tasksCsv([removed], HIERARCHY, 'UTC'))[1];

    expect(row.split(';')[2]).toBe('ELIMINADA');
  });

  it('gives a removed task no progress, rather than a zero (Roadmap GAP-77)', () => {
    const removed = card({
      deletedAt: '2026-12-04T12:00:00.000Z',
      removalCause: 'ROADMAP',
      computedProgress: 0,
    });

    const row = linesOf(tasksCsv([removed], HIERARCHY, 'UTC'))[1];

    expect(row.split(';')[10]).toBe('');
  });

  it('leaves empty what a task does not have', () => {
    const row = linesOf(tasksCsv([bare()], HIERARCHY, 'UTC'))[1];

    expect(row).toBe(';Build API;EN DESARROLLO;;;;;;;;0;No;;;;2026-10-01 23:30;2026-10-02 08:05');
  });

  it('writes the moments in the time zone asked, and the days as they are stored', () => {
    const cells = linesOf(tasksCsv([card()], HIERARCHY, 'Europe/Madrid'))[1].split(';');

    expect(cells.slice(13)).toEqual([
      '2026-12-31',
      '2026-12-20',
      '2026-10-02 01:30',
      '2026-10-02 10:05',
    ]);
  });

  it.each([
    ['plain text', 'Build API', 'Build API'],
    ['the separator', 'a;b', '"a;b"'],
    ['a quote', 'say "hi"', '"say ""hi"""'],
    ['a line break', 'one\ntwo', '"one\ntwo"'],
  ])('writes a cell with %s so it stays one cell', (_case, value, expected) => {
    expect(csvField(value)).toBe(expected);
  });

  it.each([
    ['=1+1', "'=1+1"],
    ['+cmd', "'+cmd"],
    ['-2+3', "'-2+3"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['\tindented', "'\tindented"],
    ['=HYPERLINK("http://x";"y")', '"\'=HYPERLINK(""http://x"";""y"")"'],
  ])('keeps %j from running as a formula', (value, expected) => {
    expect(csvField(value)).toBe(expected);
  });

  it('names the file with the project and the day, in the time zone asked', () => {
    const now = new Date('2026-12-03T23:30:00.000Z');

    expect([
      tasksFileName('Gestión Híbrida', now, 'UTC'),
      tasksFileName('Gestión Híbrida', now, 'Europe/Madrid'),
    ]).toEqual(['tareas-gestion-hibrida-2026-12-03.csv', 'tareas-gestion-hibrida-2026-12-04.csv']);
  });

  it('reads the board column by column, keeping the order inside each', () => {
    const cards = [
      card({ id: 'done', status: 'TERMINADA' }),
      card({ id: 'review-1', status: 'QA' }),
      card({ id: 'pending', status: 'PENDIENTE' }),
      card({ id: 'review-2', status: 'QA' }),
    ];

    expect(asTheBoardReads(groupCards(cards, 'none', EMPTY_HIERARCHY)).map(({ id }) => id)).toEqual(
      ['pending', 'review-1', 'review-2', 'done'],
    );
  });

  it('reads a grouped board lane by lane, column by column inside each (Roadmap BUG-34)', () => {
    const heldBy = (id: string, status: TaskCard['status'], name: string | null) =>
      card({
        id,
        status,
        assignee: name ? { id: name, displayName: name, kind: 'HUMAN', model: null } : null,
      });
    const cards = [
      heldBy('zed-pending', 'PENDIENTE', 'Zed'),
      heldBy('ana-done', 'TERMINADA', 'Ana'),
      heldBy('nobody-pending', 'PENDIENTE', null),
      heldBy('ana-pending', 'PENDIENTE', 'Ana'),
    ];

    expect(
      asTheBoardReads(groupCards(cards, 'assignee', EMPTY_HIERARCHY)).map(({ id }) => id),
    ).toEqual(['ana-pending', 'ana-done', 'zed-pending', 'nobody-pending']);
  });
});

describe('every task of the table (Roadmap TASK-53)', () => {
  const pageOf = (ids: string[], total: number): TaskTablePage => ({
    total,
    offset: 0,
    limit: EXPORT_PAGE_SIZE,
    sort: 'createdAt',
    dir: 'asc',
    items: ids.map((id) => card({ id })),
  });

  it('reads page after page from where the last one ended, until it has the total', async () => {
    const page = vi
      .fn()
      .mockResolvedValueOnce(pageOf(['a', 'b'], 3))
      .mockResolvedValueOnce(pageOf(['c'], 3));

    const cards = await everyTableTask(page);

    expect([cards.map((task) => task.id), page.mock.calls]).toEqual([
      ['a', 'b', 'c'],
      [
        [0, EXPORT_PAGE_SIZE],
        [2, EXPORT_PAGE_SIZE],
      ],
    ]);
  });

  it('counts once a task that moved from one page to the next between two readings', async () => {
    const page = vi
      .fn()
      .mockResolvedValueOnce(pageOf(['a', 'b'], 3))
      .mockResolvedValueOnce(pageOf(['b'], 3));

    const cards = await everyTableTask(page);

    expect(cards.map((task) => task.id)).toEqual(['a', 'b']);
  });

  it('stops at an empty page, though the total said there was more', async () => {
    const page = vi
      .fn()
      .mockResolvedValueOnce(pageOf(['a'], 5))
      .mockResolvedValueOnce(pageOf([], 5));

    const cards = await everyTableTask(page);

    expect([cards.map((task) => task.id), page.mock.calls.length]).toEqual([['a'], 2]);
  });
});
