import { describe, expect, it } from 'vitest';
import { TaskStatus } from '@pmhybrid/shared-types';
import {
  nameOf,
  removeRoadmapOwner,
  removeRoadmapRow,
  replaceRoadmapOwner,
  replaceRoadmapRowCells,
  upsertLifecycleRoadmapRow,
} from './roadmap-row-writer.util.js';
import {
  extractRoadmapYamlEntries,
  roadmapYamlEntryToRow,
} from './roadmap-yaml-entry.util.js';
import { SKILL_ROADMAP } from './skill-format.fixtures.js';

const ROADMAP = `# Roadmap

## Active work

| ID | Outcome | Acceptance check | Status | Owner | Depends on |
|---|---|---|---|---|---|
| PMH-1 | First task | check it | PENDIENTE | — | — |

## Near term

| ID | Outcome | Acceptance check | Status | Depends on |
|---|---|---|---|---|
| PMH-2 | Later | later check | TODO | — |
`;

describe('upsertLifecycleRoadmapRow', () => {
  it('replaces an existing Active row in place without touching other rows or tables', () => {
    const updated = upsertLifecycleRoadmapRow(ROADMAP, 'PMH-1', {
      outcome: 'First task',
      acceptanceCheck: 'check it',
      status: 'EN DESARROLLO',
      owner: { name: 'claude-code', kind: 'HUMAN' },
      dependsOn: '—',
    });

    expect(updated).toContain(
      '| PMH-1 | First task | check it | EN DESARROLLO | claude-code | — |',
    );
    expect(updated).toContain('| PMH-2 | Later | later check | TODO | — |');
    // Only one Active-work row line, not a duplicate.
    expect(updated.match(/PMH-1/g)).toHaveLength(1);
  });

  it('appends a new row into Active when the externalId is not yet present anywhere', () => {
    const updated = upsertLifecycleRoadmapRow(ROADMAP, 'PMH-3', {
      outcome: 'Brand new',
      acceptanceCheck: 'n/a',
      status: 'PENDIENTE',
      owner: null,
      dependsOn: '—',
    });

    expect(updated).toContain(
      '| PMH-1 | First task | check it | PENDIENTE | — | — |',
    );
    expect(updated).toContain(
      '| PMH-3 | Brand new | n/a | PENDIENTE | — | — |',
    );
  });

  it('sanitizes pipe and newline characters that would corrupt the table', () => {
    const updated = upsertLifecycleRoadmapRow(ROADMAP, 'PMH-1', {
      outcome: 'has a | pipe\nand a newline',
      acceptanceCheck: 'ok',
      status: 'PENDIENTE',
      owner: null,
      dependsOn: '—',
    });

    expect(updated).toContain('has a / pipe and a newline');
  });

  it('Roadmap GAP-19: a status write-back on a Near term row updates it in place, never duplicating it into Active', () => {
    const updated = upsertLifecycleRoadmapRow(ROADMAP, 'PMH-2', {
      outcome: 'Later',
      acceptanceCheck: 'later check',
      status: 'EN DESARROLLO',
      owner: { name: 'claude-code', kind: 'HUMAN' }, // Near term has no Owner column — must be dropped, not error
      dependsOn: '—',
    });

    expect(updated).toContain(
      '| PMH-2 | Later | later check | EN DESARROLLO | — |',
    );
    expect(updated).not.toContain('claude-code');
    // Still exactly one row for PMH-2, and it never leaked into Active work.
    expect(updated.match(/PMH-2/g)).toHaveLength(1);
    const activeSection = updated.split('## Near term')[0];
    expect(activeSection).not.toContain('PMH-2');
  });

  it('Roadmap GAP-19: a write-back on a Blocked row only ever touches its Owner cell, leaving Blocker/decision untouched', () => {
    const blocked = `${ROADMAP}
## Blocked

| ID | Blocker | Needed decision or event | Owner |
|---|---|---|---|
| PMH-4 | Waiting on legal | Sign-off | — |
`;
    const updated = upsertLifecycleRoadmapRow(blocked, 'PMH-4', {
      outcome: 'Ignored — Blocked has no Outcome column',
      acceptanceCheck: 'Ignored too',
      status: 'EN DESARROLLO', // Blocked has no Status column — must be dropped
      owner: { name: 'claude-code', kind: 'HUMAN' },
      dependsOn: '—',
    });

    expect(updated).toContain(
      '| PMH-4 | Waiting on legal | Sign-off | claude-code |',
    );
    expect(updated).not.toContain('Ignored');
    expect(updated.match(/PMH-4/g)).toHaveLength(1);
  });
});

describe('replaceRoadmapRowCells', () => {
  const BLOCKED = `${ROADMAP}
## Blocked

| ID | Blocker | Needed decision or event | Owner |
|---|---|---|---|
| PMH-4 | Waiting on legal | Sign-off | Ana |
`;

  it('rewrites only the named cells, keeping the row in its own table', () => {
    const result = replaceRoadmapRowCells(ROADMAP, 'PMH-2', {
      Outcome: 'Later, renamed',
      'Acceptance check': 'new check',
    });

    expect(result?.replaced).toEqual(['Outcome', 'Acceptance check']);
    expect(result?.markdown).toContain(
      '| PMH-2 | Later, renamed | new check | TODO | — |',
    );
    expect(result?.markdown).toContain(
      '| PMH-1 | First task | check it | PENDIENTE | — | — |',
    );
    expect(result?.markdown.match(/PMH-2/g)).toHaveLength(1);
  });

  it('leaves the other cells of an Active row exactly as the document has them', () => {
    const result = replaceRoadmapRowCells(ROADMAP, 'PMH-1', {
      Outcome: 'First task | v2',
    });

    expect(result?.markdown).toContain(
      '| PMH-1 | First task / v2 | check it | PENDIENTE | — | — |',
    );
  });

  it('skips headers the row table lacks, and returns null for an unknown row', () => {
    const blocked = replaceRoadmapRowCells(BLOCKED, 'PMH-4', {
      Outcome: 'Not a Blocked column',
    });
    expect(blocked?.replaced).toEqual([]);
    expect(blocked?.markdown).toBe(BLOCKED.split(/\r?\n/).join('\n'));

    expect(
      replaceRoadmapRowCells(ROADMAP, 'PMH-99', { Outcome: 'x' }),
    ).toBeNull();
  });
});

describe('removeRoadmapRow', () => {
  it('takes the row out of its own table and leaves every other row alone', () => {
    const updated = removeRoadmapRow(
      `${ROADMAP}| PMH-5 | Also later | check | TODO | — |\n`,
      'PMH-2',
    );

    expect(updated).not.toContain('PMH-2');
    expect(updated).toContain('| PMH-5 | Also later | check | TODO | — |');
    expect(updated).toContain(
      '| PMH-1 | First task | check it | PENDIENTE | — | — |',
    );
  });

  it('puts the placeholder row back when the table would be left empty', () => {
    const updated = removeRoadmapRow(ROADMAP, 'PMH-1');

    expect(updated).not.toContain('PMH-1');
    expect(updated).toContain(
      '|---|---|---|---|---|---|\n| — | — | — | — | — | — |',
    );
  });

  it('returns null for a row no table holds', () => {
    expect(removeRoadmapRow(ROADMAP, 'PMH-99')).toBeNull();
  });
});

const NEW_FORMAT_ROADMAP = `# Roadmap

## Plan

### TASK-42 — Add sync-strategy selector

\`\`\`yaml
id: TASK-42
type: TASK
title: Add sync-strategy selector
status: READY
depends_on:
  - TASK-31
acceptance_criteria:
  - id: AC-1
    description: Original criterion.
    status: pending
\`\`\`

## Cross-cutting

### GAP-05 — Some other entry

\`\`\`yaml
id: GAP-05
type: GAP
title: Some other entry
status: BACKLOG
\`\`\`
`;

describe('upsertLifecycleRoadmapRow (new format)', () => {
  it('updates only the target entry, leaving every other entry byte-for-byte untouched', () => {
    const updated = upsertLifecycleRoadmapRow(NEW_FORMAT_ROADMAP, 'TASK-42', {
      outcome: 'Add sync-strategy selector',
      acceptanceCheck: 'Original criterion.',
      status: 'EN_DESARROLLO',
      owner: { name: 'claude', kind: 'AI_AGENT' },
      dependsOn: 'TASK-31',
    });

    const entries = extractRoadmapYamlEntries(updated);
    const task42 = entries.find((e) => e.id === 'TASK-42')!;
    expect(task42.data.status).toBe('IN_PROGRESS');
    expect(task42.data.assigned_agent).toBe('claude');
    expect(task42.data.executor).toBe('AI');
    // GAP-05's block is untouched.
    expect(updated).toContain('### GAP-05 — Some other entry');
    const gap05 = entries.find((e) => e.id === 'GAP-05')!;
    expect(gap05.data.status).toBe('BACKLOG');
  });

  it('appends a brand-new entry to Cross-cutting when the id does not exist yet', () => {
    const updated = upsertLifecycleRoadmapRow(NEW_FORMAT_ROADMAP, 'PMH-9', {
      outcome: 'Brand new task',
      acceptanceCheck: 'n/a',
      status: 'PENDIENTE',
      owner: null,
      dependsOn: '—',
    });

    const entries = extractRoadmapYamlEntries(updated);
    const created = entries.find((e) => e.id === 'PMH-9')!;
    expect(created).toBeDefined();
    expect(created.type).toBe('TASK');
    expect(created.data.status).toBe('BACKLOG');
    expect(created.data.title).toBe('Brand new task');
    // Existing entries still present.
    expect(entries.map((e) => e.id)).toContain('TASK-42');
  });

  it('appends a first entry to a genuinely empty new-format Roadmap.md, instead of throwing (GAP-28 BUG-02)', () => {
    // Before BUG-02's fix, looksLikeNewFormatRoadmap misread this as an
    // empty old-format document, so upsertLifecycleRoadmapRow took the
    // old-format branch and threw "Roadmap.md has no Active work table
    // to write into" -- there is no such table here. It must now append
    // a well-formed entry via the new-format path instead.
    const emptyNewFormatRoadmap =
      '# Roadmap\n\n## Plan\n\nNo entries yet.\n\n## Cross-cutting\n\nNo entries yet.\n';

    const updated = upsertLifecycleRoadmapRow(emptyNewFormatRoadmap, 'PMH-1', {
      outcome: 'First task in an empty file',
      acceptanceCheck: 'n/a',
      status: 'PENDIENTE',
      owner: null,
      dependsOn: '—',
    });

    const entries = extractRoadmapYamlEntries(updated);
    expect(entries.map((e) => e.id)).toEqual(['PMH-1']);
    expect(entries[0].data.title).toBe('First task in an empty file');
  });

  it('leaves a BLOCKED entry blocked, mirroring the old format Blocked table having no Status column', () => {
    const blockedRoadmap = `# Roadmap

## Cross-cutting

### GAP-07 — Needs a decision first

\`\`\`yaml
id: GAP-07
type: GAP
title: Needs a decision first
status: BLOCKED
blocked_by:
  - DEC-003
owner:
  type: HUMAN
  name: Christian
\`\`\`
`;

    const updated = upsertLifecycleRoadmapRow(blockedRoadmap, 'GAP-07', {
      outcome: 'Needs a decision first',
      acceptanceCheck: 'n/a',
      status: 'EN_DESARROLLO',
      owner: { name: 'claude', kind: 'AI_AGENT' },
      dependsOn: '—',
    });

    const entries = extractRoadmapYamlEntries(updated);
    const gap07 = entries.find((e) => e.id === 'GAP-07')!;
    // Status and blocked_by pass through untouched...
    expect(gap07.data.status).toBe('BLOCKED');
    expect(gap07.data.blocked_by).toEqual(['DEC-003']);
    // ...but Owner still updates, same as the old format's Blocked row.
    expect(gap07.data.assigned_agent).toBe('claude');
    expect(gap07.data.executor).toBe('AI');
  });
});

describe('replaceRoadmapRowCells (new format)', () => {
  it('rewrites only title and acceptance_criteria, preserving every other field', () => {
    const result = replaceRoadmapRowCells(NEW_FORMAT_ROADMAP, 'TASK-42', {
      Outcome: 'Renamed task',
      'Acceptance check': 'New criterion.',
    });

    expect(result?.replaced).toEqual(['Outcome', 'Acceptance check']);
    const entries = extractRoadmapYamlEntries(result!.markdown);
    const task42 = entries.find((e) => e.id === 'TASK-42')!;
    expect(task42.data.title).toBe('Renamed task');
    expect(task42.data.acceptance_criteria).toEqual([
      { id: 'AC-1', description: 'New criterion.', status: 'pending' },
    ]);
    // depends_on, untouched by this edit, survives verbatim.
    expect(task42.data.depends_on).toEqual(['TASK-31']);
  });

  it('returns null for an id no entry holds', () => {
    expect(
      replaceRoadmapRowCells(NEW_FORMAT_ROADMAP, 'PMH-99', { Outcome: 'x' }),
    ).toBeNull();
  });
});

describe('removeRoadmapRow (new format)', () => {
  it('removes the whole entry (heading + block) and leaves the rest intact', () => {
    const updated = removeRoadmapRow(NEW_FORMAT_ROADMAP, 'TASK-42');
    expect(updated).not.toBeNull();
    expect(updated).not.toContain('TASK-42');
    expect(updated).toContain('### GAP-05 — Some other entry');
    const entries = extractRoadmapYamlEntries(updated!);
    expect(entries.map((e) => e.id)).toEqual(['GAP-05']);
  });

  it('returns null for an id no entry holds', () => {
    expect(removeRoadmapRow(NEW_FORMAT_ROADMAP, 'PMH-99')).toBeNull();
  });
});

describe('replaceRoadmapOwner (Roadmap GAP-35a)', () => {
  const entry = (id: string, lines: string[]) =>
    [
      `### ${id} — Entry`,
      '',
      '```yaml',
      `id: ${id}`,
      'type: TASK',
      ...lines,
      '```',
      '',
    ].join('\n');
  const doc = (...entries: string[]) =>
    ['# Roadmap', '', '## Plan', '', ...entries].join('\n');
  const at = '2026-09-21T10:00:00.000Z';

  it('writes an agent as executor + assigned_agent and leaves the accountable owner alone', () => {
    const markdown = doc(
      entry('T-1', [
        'status: READY',
        'owner:',
        '  type: HUMAN',
        '  name: Cristian',
      ]),
      entry('T-2', ['status: READY']),
    );

    const updated = replaceRoadmapOwner(
      markdown,
      'T-1',
      { name: 'claude', kind: 'AI_AGENT' },
      at,
    )!;
    const t1 = extractRoadmapYamlEntries(updated).find((e) => e.id === 'T-1')!;

    expect(t1.data.executor).toBe('AI');
    expect(t1.data.assigned_agent).toBe('claude');
    expect(t1.data.owner).toEqual({ type: 'HUMAN', name: 'Cristian' });
    expect(t1.data.updated_at).toBe(at);
    expect(roadmapYamlEntryToRow(t1)).toMatchObject({
      ownerName: 'claude',
      ownerKind: 'AI_AGENT',
    });
    // The other entry is byte-for-byte what it was.
    expect(updated).toContain(entry('T-2', ['status: READY']));
  });

  it('moving a task from an agent to a person removes the agent form, so the next read does not hand it back', () => {
    const markdown = doc(
      entry('T-1', [
        'status: IN_PROGRESS',
        'executor: AI',
        'assigned_agent: claude',
      ]),
    );

    const updated = replaceRoadmapOwner(
      markdown,
      'T-1',
      { name: 'Ana García', kind: 'HUMAN' },
      at,
    )!;
    const t1 = extractRoadmapYamlEntries(updated).find((e) => e.id === 'T-1')!;

    expect(t1.data.assigned_agent).toBeUndefined();
    expect(t1.data.executor).toBe('HUMAN');
    expect(t1.data.owner).toEqual({ type: 'HUMAN', name: 'Ana García' });
    expect(roadmapYamlEntryToRow(t1)).toMatchObject({
      ownerName: 'Ana García',
      ownerKind: 'HUMAN',
    });
  });

  it('returns null when there is nothing to write into', () => {
    const markdown = doc(entry('T-1', ['status: READY']));
    expect(
      replaceRoadmapOwner(markdown, 'NOPE', { name: 'x', kind: 'HUMAN' }, at),
    ).toBeNull();
  });

  it('rewrites the Owner cell of an old-format Active row, and does nothing for a table with no Owner column', () => {
    const active = replaceRoadmapOwner(
      ROADMAP,
      'PMH-1',
      { name: 'claude', kind: 'AI_AGENT' },
      at,
    );
    expect(active).toContain(
      `| PMH-1 | First task | check it | PENDIENTE | claude@${at} | — |`,
    );

    // PMH-2 sits in Near term, which has no Owner column.
    expect(
      replaceRoadmapOwner(
        ROADMAP,
        'PMH-2',
        { name: 'claude', kind: 'AI_AGENT' },
        at,
      ),
    ).toBeNull();
  });
});

describe('removeRoadmapOwner (Roadmap GAP-63)', () => {
  const at = '2026-12-03T10:00:00.000Z';
  const names = ['Claude Sonnet', 'claude'];
  const owned = (owner: string) =>
    ROADMAP.replace('| PENDIENTE | — | — |', `| PENDIENTE | ${owner} | — |`);
  const entryDoc = (lines: string[]) =>
    [
      '# Roadmap',
      '',
      '## Plan',
      '',
      '### T-1 — Entry',
      '',
      '```yaml',
      'id: T-1',
      'type: TASK',
      'status: IN_PROGRESS',
      ...lines,
      '```',
      '',
    ].join('\n');
  const dataOf = (markdown: string) =>
    extractRoadmapYamlEntries(markdown).find((e) => e.id === 'T-1')!.data;

  it.each([
    ['the bare name', 'Claude Sonnet'],
    ['a name the agent also goes by, with its claim time', `claude@${at}`],
    ['the name spelt with other case and spacing', 'CLAUDE   sonnet'],
  ])('empties the Owner cell that holds %s', (_label, owner) => {
    const updated = removeRoadmapOwner(owned(owner), 'PMH-1', names, at);

    expect(updated).toBe(owned('—'));
  });

  it('changes only the owned row of a skill table', () => {
    const updated = removeRoadmapOwner(SKILL_ROADMAP, 'F01-E01-T01', names, at);

    expect(updated).toBe(
      SKILL_ROADMAP.replace(
        '| IN_PROGRESS | claude@2026-09-21T10:00:00Z |',
        '| IN_PROGRESS | — |',
      ),
    );
  });

  it.each([
    ['somebody else', owned('codex')],
    ['nobody', owned('—')],
  ])('writes nothing into a row that names %s', (_label, markdown) => {
    expect(removeRoadmapOwner(markdown, 'PMH-1', names, at)).toBeNull();
  });

  it.each([
    ['a table with no Owner column', 'PMH-2'],
    ['no table', 'NOPE'],
  ])('writes nothing for a row of %s', (_label, id) => {
    expect(removeRoadmapOwner(owned('claude'), id, names, at)).toBeNull();
  });

  it('takes an agent out of an entry, leaving who is accountable and the kind of executor', () => {
    const markdown = entryDoc([
      'executor: AI',
      'assigned_agent: claude',
      'owner:',
      '  type: HUMAN',
      '  name: Cristian',
    ]);

    const data = dataOf(removeRoadmapOwner(markdown, 'T-1', names, at)!);

    expect(data).toEqual({
      id: 'T-1',
      type: 'TASK',
      status: 'IN_PROGRESS',
      executor: 'AI',
      owner: { type: 'HUMAN', name: 'Cristian' },
      updated_at: at,
    });
  });

  it('takes a person out of an entry that names them as owner', () => {
    const markdown = entryDoc([
      'executor: HUMAN',
      'owner:',
      '  type: HUMAN',
      '  name: Ana García',
    ]);

    const data = dataOf(
      removeRoadmapOwner(markdown, 'T-1', ['Ana García'], at)!,
    );

    expect(data.owner).toBeUndefined();
  });

  it('takes them out of both fields when both name them', () => {
    const markdown = entryDoc([
      'executor: AI',
      'assigned_agent: claude',
      'owner:',
      '  type: AI',
      '  name: Claude Sonnet',
    ]);

    const row = roadmapYamlEntryToRow(
      extractRoadmapYamlEntries(
        removeRoadmapOwner(markdown, 'T-1', names, at)!,
      )[0],
    );

    expect(row.ownerName).toBeUndefined();
  });

  it('writes nothing into an entry that names somebody else', () => {
    const markdown = entryDoc(['executor: AI', 'assigned_agent: codex']);

    expect(removeRoadmapOwner(markdown, 'T-1', names, at)).toBeNull();
  });
});

describe('line endings are preserved (Roadmap GAP-35e)', () => {
  const crlf = (text: string) => text.replace(/\r?\n/g, '\r\n');
  const bareLf = /(?<!\r)\n/;

  it('keeps an old-format CRLF file CRLF through every writer, changing only the edited row', () => {
    const doc = crlf(ROADMAP);
    const at = '2026-09-21T10:00:00.000Z';

    const results = [
      upsertLifecycleRoadmapRow(doc, 'PMH-1', {
        outcome: 'First task',
        acceptanceCheck: 'check it',
        status: 'EN DESARROLLO',
        owner: null,
        dependsOn: '—',
      }),
      upsertLifecycleRoadmapRow(doc, 'PMH-9', {
        outcome: 'Brand new',
        acceptanceCheck: 'n/a',
        status: 'PENDIENTE',
        owner: null,
        dependsOn: '—',
      }),
      replaceRoadmapRowCells(doc, 'PMH-1', { Outcome: 'Renamed' })!.markdown,
      replaceRoadmapOwner(
        doc,
        'PMH-1',
        { name: 'claude', kind: 'AI_AGENT' },
        at,
      )!,
      removeRoadmapRow(doc, 'PMH-2')!,
    ];

    for (const updated of results) {
      expect(bareLf.test(updated)).toBe(false);
      expect(updated.includes('\r\n')).toBe(true);
    }
    // Only the touched row differs from the original.
    const renamed = results[2].split('\r\n');
    const original = doc.split('\r\n');
    expect(renamed.filter((line, i) => line !== original[i])).toHaveLength(1);
  });

  it('keeps a new-format CRLF file CRLF through every writer, changing only the edited entry', () => {
    const doc = crlf(NEW_FORMAT_ROADMAP);
    const at = '2026-09-21T10:00:00.000Z';

    const results = [
      upsertLifecycleRoadmapRow(doc, 'TASK-42', {
        outcome: 'Add sync-strategy selector',
        acceptanceCheck: 'x',
        status: 'EN_DESARROLLO',
        owner: { name: 'claude', kind: 'AI_AGENT' },
        dependsOn: 'TASK-31',
      }),
      upsertLifecycleRoadmapRow(doc, 'PMH-9', {
        outcome: 'Brand new task',
        acceptanceCheck: 'n/a',
        status: 'PENDIENTE',
        owner: null,
        dependsOn: '—',
      }),
      replaceRoadmapOwner(doc, 'TASK-42', { name: 'Ana', kind: 'HUMAN' }, at)!,
      removeRoadmapRow(doc, 'GAP-05')!,
    ];

    for (const updated of results) {
      expect(bareLf.test(updated)).toBe(false);
    }
    // Lines outside the edited entry are byte-for-byte the original ones.
    const edited = results[2].split('\r\n');
    const original = doc.split('\r\n');
    const untouched = edited.filter((line) => original.includes(line));
    expect(untouched.length).toBeGreaterThan(edited.length - 12);
  });

  it('leaves an LF file LF', () => {
    const updated = replaceRoadmapRowCells(ROADMAP, 'PMH-1', {
      Outcome: 'Renamed',
    })!.markdown;
    expect(updated.includes('\r')).toBe(false);
  });
});

describe('replaceRoadmapRowCells priority and progress (Roadmap GAP-35c)', () => {
  const ENTRY = `# Roadmap

## Plan

### TASK-1 — Entry

\`\`\`yaml
id: TASK-1
type: TASK
title: Entry
status: READY
priority: P2
progress: 10
\`\`\`

### TASK-2 — Words

\`\`\`yaml
id: TASK-2
type: TASK
title: Words
status: READY
priority: LOW
\`\`\`
`;
  const dataOf = (markdown: string, id: string) =>
    extractRoadmapYamlEntries(markdown).find((e) => e.id === id)!.data;

  it('sets both in an entry, in the notation the schema uses', () => {
    const result = replaceRoadmapRowCells(ENTRY, 'TASK-1', {
      Priority: 'CRITICAL',
      Progress: '75',
    });

    expect(result?.replaced).toEqual(['Priority', 'Progress']);
    expect(dataOf(result!.markdown, 'TASK-1')).toMatchObject({
      priority: 'P0',
      progress: 75,
    });
  });

  it('keeps a document that spells its priorities as words in its own words', () => {
    const result = replaceRoadmapRowCells(ENTRY, 'TASK-2', {
      Priority: 'CRITICAL',
    });

    expect(dataOf(result!.markdown, 'TASK-2').priority).toBe('CRITICAL');
  });

  it('takes the field out when it is cleared', () => {
    const result = replaceRoadmapRowCells(ENTRY, 'TASK-1', {
      Priority: '',
      Progress: '',
    });

    const data = dataOf(result!.markdown, 'TASK-1');
    expect('priority' in data).toBe(false);
    expect('progress' in data).toBe(false);
  });

  it('has nowhere to put them in a table, and says so by not reporting them written', () => {
    const result = replaceRoadmapRowCells(ROADMAP, 'PMH-1', {
      Priority: 'HIGH',
      Progress: '50',
    });

    expect(result?.replaced).toEqual([]);
    expect(result?.markdown).toBe(ROADMAP);
  });

  it('writes what a new entry has, and only when it has it', () => {
    const fields = {
      outcome: 'From the app',
      acceptanceCheck: 'Verified',
      status: 'PENDIENTE',
      owner: null,
      dependsOn: '',
    };
    const withBoth = upsertLifecycleRoadmapRow(ENTRY, 'PMH-9', {
      ...fields,
      priority: 'HIGH',
      progress: 20,
    });
    expect(dataOf(withBoth, 'PMH-9')).toMatchObject({
      priority: 'P1',
      progress: 20,
    });

    const withNeither = dataOf(
      upsertLifecycleRoadmapRow(ENTRY, 'PMH-10', {
        ...fields,
        priority: null,
        progress: null,
      }),
      'PMH-10',
    );
    expect('priority' in withNeither).toBe(false);
    expect('progress' in withNeither).toBe(false);
  });
});

describe('a table with the Name and Description of the latest skill (Roadmap TASK-26)', () => {
  const NAMED = `# Roadmap

## Active work

| ID | Name | Description | Acceptance check | Status | Owner | Depends on | Pause reason |
|---|---|---|---|---|---|---|---|
| PMH-1 | First task | The long text of the first task | check it | TODO | — | — | — |

## Near term

| ID | Name | Acceptance check | Status | Depends on |
|---|---|---|---|---|
| PMH-2 | Later | later check | TODO | — |
`;
  const fields = {
    outcome: 'One two three four five six seven eight nine ten eleven twelve',
    acceptanceCheck: 'it is done',
    status: TaskStatus.EN_DESARROLLO,
    owner: null,
    dependsOn: '—',
  };
  const rowOf = (markdown: string, id: string) =>
    markdown
      .split('\n')
      .find((line) => line.startsWith(`| ${id} |`))!
      .split('|')
      .map((cell) => cell.trim())
      .slice(1, -1);

  it('names a new row by the first 10 words of the title and keeps the whole title as its Description', () => {
    const written = upsertLifecycleRoadmapRow(NAMED, 'PMH-9', fields);

    expect(rowOf(written, 'PMH-9').slice(0, 3)).toEqual([
      'PMH-9',
      'One two three four five six seven eight nine ten',
      'One two three four five six seven eight nine ten eleven twelve',
    ]);
  });

  it('keeps a short title whole as the Name', () => {
    const written = upsertLifecycleRoadmapRow(NAMED, 'PMH-9', {
      ...fields,
      outcome: 'Fix the login',
    });

    expect(rowOf(written, 'PMH-9').slice(1, 3)).toEqual([
      'Fix the login',
      'Fix the login',
    ]);
  });

  it('updates an existing row in place: the Name follows the title, the Description is left as the document has it', () => {
    const written = upsertLifecycleRoadmapRow(NAMED, 'PMH-1', {
      ...fields,
      outcome: 'Renamed task',
    });

    expect(rowOf(written, 'PMH-1').slice(0, 3)).toEqual([
      'PMH-1',
      'Renamed task',
      'The long text of the first task',
    ]);
  });

  it('writes a title edit into the Name only, in whichever table holds the row', () => {
    const edited = replaceRoadmapRowCells(NAMED, 'PMH-2', {
      Outcome: 'A different later name',
    })!;

    expect(edited.replaced).toEqual(['Outcome']);
    expect(rowOf(edited.markdown, 'PMH-2')).toEqual([
      'PMH-2',
      'A different later name',
      'later check',
      'TODO',
      '—',
    ]);
    const long = replaceRoadmapRowCells(NAMED, 'PMH-1', {
      Outcome: fields.outcome,
    })!;
    expect(rowOf(long.markdown, 'PMH-1').slice(1, 3)).toEqual([
      'One two three four five six seven eight nine ten',
      'The long text of the first task',
    ]);
  });

  it('writes a row the skill check accepts: a Name that is never empty and never over 10 words', () => {
    for (const outcome of ['x', 'a b c d e f g h i j k l m n o p']) {
      const name = rowOf(
        upsertLifecycleRoadmapRow(NAMED, 'PMH-9', { ...fields, outcome }),
        'PMH-9',
      )[1];
      expect(name.split(/\s+/).length).toBeLessThanOrEqual(10);
      expect(name).not.toBe('');
    }
  });
});

describe('nameOf (Roadmap TASK-26)', () => {
  it('is the title up to 10 words, and its first 10 beyond that', () => {
    expect(nameOf('  Fix   the login ')).toBe('Fix the login');
    expect(nameOf('1 2 3 4 5 6 7 8 9 10 11')).toBe('1 2 3 4 5 6 7 8 9 10');
    expect(nameOf('   ')).toBe('—');
  });
});
