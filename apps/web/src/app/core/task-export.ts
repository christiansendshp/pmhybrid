import { actorKindLabel } from './actor-kind.js';
import { type BoardLane, isBlocked } from './board.js';
import type { ProjectHierarchy } from './hierarchy.service.js';
import { label } from './labels.js';
import { slug } from './report.js';
import { KANBAN_STATUSES, statusLabel } from './task-status-policy.js';
import { listedStatus, type TaskCard, type TaskTablePage } from './tasks.service.js';

/** The largest page the table of tasks hands out (`MAX_PAGE_SIZE` in the API); a larger one is refused. */
export const EXPORT_PAGE_SIZE = 500;

/** What an Excel whose decimal mark is the comma, as in Spanish, reads as the break between columns. */
const SEPARATOR = ';';
const LINE_END = '\r\n';
/** Says the file is UTF-8, so a spreadsheet reads the accents. */
const BYTE_ORDER_MARK = '﻿';
/** A spreadsheet takes a cell starting with one of these for a formula. */
const FORMULA_START = /^[=+\-@\t\r\n]/;
const NEEDS_QUOTES = /[";\r\n]/;

/** One cell: never a formula, and quoted when it holds the separator, a quote or a line break. */
export function csvField(value: string): string {
  // The apostrophe is how a spreadsheet is told "this is text": a title must never run.
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return NEEDS_QUOTES.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** `2026-10-01 07:30` in the time zone given, or the browser's own: a form a spreadsheet reads as a date. */
function stamper(timeZone?: string): (iso: string) => string {
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return (iso) => {
    const parts = new Map(
      format.formatToParts(new Date(iso)).map((part) => [part.type, part.value]),
    );
    return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')} ${parts.get('hour')}:${parts.get('minute')}`;
  };
}

type Column = readonly [header: string, value: (card: TaskCard) => string];

/** The columns of the file, in order. */
function columns(hierarchy: ProjectHierarchy, stamp: (iso: string) => string): Column[] {
  const nameOf = (items: readonly { id: string; name: string }[], id: string | null) =>
    items.find((item) => item.id === id)?.name ?? '';
  // A due or estimated date is a day, stored as its midnight in UTC: the day is read as written.
  const day = (iso: string | null) => iso?.slice(0, 10) ?? '';
  return [
    ['ID', (card) => card.externalId ?? ''],
    ['Título', (card) => card.title],
    ['Estado', (card) => statusLabel(listedStatus(card))],
    ['Prioridad', (card) => (card.priority ? label('priority', card.priority) : '')],
    ['Responsable', (card) => card.assignee?.displayName ?? ''],
    ['Tipo de responsable', (card) => (card.assignee ? actorKindLabel(card.assignee.kind) : '')],
    ['Modelo', (card) => card.assignee?.model ?? ''],
    ['Revisor', (card) => card.reviewer?.displayName ?? ''],
    ['Fase', (card) => nameOf(hierarchy.phases, card.phaseId)],
    ['Épica', (card) => nameOf(hierarchy.epics, card.epicId)],
    // A whole number: a decimal point is not a decimal mark to a Spanish Excel. A removed task counts
    // towards no progress, so it is given none rather than a zero (Roadmap GAP-77).
    ['Avance (%)', (card) => (card.deletedAt ? '' : String(Math.round(card.computedProgress)))],
    ['Bloqueada', (card) => (isBlocked(card) ? 'Sí' : 'No')],
    ['Motivo del bloqueo', (card) => card.blockedReason ?? ''],
    ['Vence', (card) => day(card.dueDate)],
    ['Fecha estimada', (card) => day(card.estimatedDate)],
    ['En la etapa desde', (card) => stamp(card.statusChangedAt)],
    ['Actualizada', (card) => stamp(card.updatedAt)],
  ];
}

/**
 * The tasks as a CSV file (Roadmap TASK-53), one row each, that a Spanish Excel opens in columns:
 * `;` between them, CRLF between rows and a UTF-8 mark at the start.
 */
export function tasksCsv(
  cards: readonly TaskCard[],
  hierarchy: ProjectHierarchy,
  timeZone?: string,
): string {
  const table = columns(hierarchy, stamper(timeZone));
  const rows = [
    table.map(([header]) => header),
    ...cards.map((card) => table.map(([, value]) => value(card))),
  ];
  return BYTE_ORDER_MARK + rows.map((row) => row.map(csvField).join(SEPARATOR) + LINE_END).join('');
}

/** The name of the file: the project and the day it was exported. */
export function tasksFileName(projectName: string, now: Date, timeZone?: string): string {
  const today = stamper(timeZone)(now.toISOString()).slice(0, 10);
  return `tareas-${slug(projectName)}-${today}.csv`;
}

/**
 * The board's cards as it is read: lane by lane from the top, each lane column by column from left to
 * right, each column keeping the order it shows. A board without grouping is a single lane.
 */
export function asTheBoardReads(lanes: readonly BoardLane[]): TaskCard[] {
  return lanes.flatMap((lane) => KANBAN_STATUSES.flatMap((status) => lane.columns[status]));
}

/**
 * Every task the table of tasks keeps, read a page at a time. It moves on by what came back, stops at an
 * empty page, and counts a task once: tasks can change between two requests.
 */
export async function everyTableTask(
  page: (offset: number, limit: number) => Promise<TaskTablePage>,
): Promise<TaskCard[]> {
  const cards = new Map<string, TaskCard>();
  let offset = 0;
  for (;;) {
    const answer = await page(offset, EXPORT_PAGE_SIZE);
    for (const card of answer.items) {
      cards.set(card.id, card);
    }
    offset += answer.items.length;
    if (answer.items.length === 0 || offset >= answer.total) {
      return [...cards.values()];
    }
  }
}
