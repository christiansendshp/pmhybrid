import type { Task } from '@prisma/client';
import type { ParsedRoadmapRow } from '../roadmap/roadmap-parser.service.js';
import { sanitizeField } from '../roadmap/roadmap-row-writer.util.js';
import { sourceTitleOf } from '../title-normalization/title-state.util.js';

/** What sync does with the `Description` cell of a row (Roadmap GAP-79). */
export type DescriptionVerdict =
  /** The cell says nothing new. */
  | 'none'
  /** Only the cell is remembered: the task already holds it, it only repeats the title, or it is read for the first time over text the task has. */
  | 'remember'
  /** The cell changed and the task still has what the document said before: the task follows. */
  | 'follow'
  /** The cell changed and the task's text was changed in PM Hub since: a person decides. */
  | 'conflict';

type Titled = Pick<Task, 'title' | 'originalTitle'>;

/**
 * Whether a cell only repeats the task's title (what PM Hub writes beside a `Name`, flattened as every
 * cell is, or the title as the document had it before it was normalized): that says nothing more.
 */
export function repeatsTitle(cell: string, task: Titled): boolean {
  return [task.title, sourceTitleOf(task)].some(
    (title) => cell === title || cell === sanitizeField(title),
  );
}

/**
 * What a new task takes of its row: the description, unless the cell only repeats the title, and the
 * cell as read, `''` for a row that has none, so that the first thing a document later says there is
 * news and not a first read.
 */
export function descriptionOfNewTask(
  row: ParsedRoadmapRow,
  title: string,
): { description: string | undefined; documentDescription: string } {
  const cell = row.description;
  return {
    description:
      cell !== undefined && !repeatsTitle(cell, { title, originalTitle: null })
        ? cell
        : undefined,
    documentDescription: cell ?? '',
  };
}

/**
 * Tells a change of the cell from what the task holds, against the cell as it was last read
 * (`documentDescription`, `''` for a read that found nothing, null for a task that never read it),
 * because the description is only read from the document, never written back: a task that differs from
 * the cell is not by itself a conflict, one that differs from what the cell said is. A task with no
 * text, or the one the system generated, takes the cell at once; a cell read for the first time never
 * replaces text the task already has.
 */
export function judgeDescription(
  cell: string | undefined,
  task: Pick<
    Task,
    | 'title'
    | 'originalTitle'
    | 'description'
    | 'documentDescription'
    | 'generatedDescription'
  >,
): DescriptionVerdict {
  const read = task.documentDescription;
  if (cell === undefined) {
    return read === null ? 'remember' : 'none';
  }
  if (cell === read) {
    return 'none';
  }
  if (task.description === cell || repeatsTitle(cell, task)) {
    return 'remember';
  }
  if (!task.description || task.description === task.generatedDescription) {
    return 'follow';
  }
  if (read === null) {
    return 'remember';
  }
  return task.description === read ? 'follow' : 'conflict';
}
