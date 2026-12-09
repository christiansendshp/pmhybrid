import { describe, expect, it } from 'vitest';
import { RoadmapTable } from '@pmhybrid/shared-types';
import type { ParsedRoadmapRow } from '../roadmap/roadmap-parser.service.js';
import {
  descriptionOfNewTask,
  judgeDescription,
  repeatsTitle,
  type DescriptionVerdict,
} from './row-description.util.js';

const titled = { title: 'Short name', originalTitle: null };

describe('repeatsTitle (Roadmap GAP-79)', () => {
  it('is true for the title itself', () => {
    expect(repeatsTitle('Short name', titled)).toBe(true);
  });

  it('is true for the title the document had before it was normalized', () => {
    expect(
      repeatsTitle('The long title as the row had it', {
        title: 'A short one',
        originalTitle: 'The long title as the row had it',
      }),
    ).toBe(true);
  });

  it('is true for the title as a cell holds it, with a pipe turned into a slash', () => {
    expect(
      repeatsTitle('Read a/b files', {
        title: 'Read a|b files',
        originalTitle: null,
      }),
    ).toBe(true);
  });

  it('is false for a text that says more', () => {
    expect(repeatsTitle('More than the name', titled)).toBe(false);
  });
});

describe('descriptionOfNewTask (Roadmap GAP-79)', () => {
  const row = (description?: string): ParsedRoadmapRow => ({
    externalId: 'T-1',
    table: RoadmapTable.ACTIVE,
    description,
  });

  it('takes the cell as the description and remembers it', () => {
    expect(
      descriptionOfNewTask(row('More than the name'), 'Short name'),
    ).toEqual({
      description: 'More than the name',
      documentDescription: 'More than the name',
    });
  });

  it('remembers a cell that only repeats the title without taking it', () => {
    expect(descriptionOfNewTask(row('Short name'), 'Short name')).toEqual({
      description: undefined,
      documentDescription: 'Short name',
    });
  });

  it('remembers that a row without a cell had nothing to read', () => {
    expect(descriptionOfNewTask(row(), 'Short name')).toEqual({
      description: undefined,
      documentDescription: '',
    });
  });
});

describe('judgeDescription (Roadmap GAP-79)', () => {
  const held = (
    description: string | null,
    documentDescription: string | null,
    generatedDescription: string | null = null,
  ) => ({ ...titled, description, documentDescription, generatedDescription });

  it.each<
    [string, string | undefined, ReturnType<typeof held>, DescriptionVerdict]
  >([
    [
      'a row with no cell, once it was read',
      undefined,
      held('Mine', 'Old'),
      'none',
    ],
    [
      'a row with no cell, never read',
      undefined,
      held('Mine', null),
      'remember',
    ],
    ['a cell that has not changed', 'Old', held('Mine', 'Old'), 'none'],
    ['a cell the task already holds', 'New', held('New', 'Old'), 'remember'],
    [
      'a cell that repeats the title',
      'Short name',
      held(null, null),
      'remember',
    ],
    ['a task with no text', 'New', held(null, 'Old'), 'follow'],
    ['a task with an empty text', 'New', held('', null), 'follow'],
    [
      'a text the system generated',
      'New',
      held('Generated', null, 'Generated'),
      'follow',
    ],
    ['a text the document said before', 'New', held('Old', 'Old'), 'follow'],
    [
      'a text edited since the cell was read',
      'New',
      held('Mine', 'Old'),
      'conflict',
    ],
    [
      'a text written in the app over a cell that was empty',
      'New',
      held('Mine', ''),
      'conflict',
    ],
    [
      'a first read over a text the task has',
      'New',
      held('Mine', null),
      'remember',
    ],
  ])('judges %s', (_name, cell, current, verdict) => {
    expect(judgeDescription(cell, current)).toBe(verdict);
  });
});
