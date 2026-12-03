import { describe, expect, it } from 'vitest';
import { describeAuditChanges, formatAuditValue, unnamedReferences } from './audit-format.js';

describe('describeAuditChanges', () => {
  it('pairs previous and new values per changed field, with the field in Spanish', () => {
    expect(
      describeAuditChanges({
        previousValue: { title: 'Old', progressPercent: 10 },
        newValue: { title: 'New', progressPercent: 60 },
      }),
    ).toEqual([
      { field: 'title', label: 'Título', from: 'Old', to: 'New' },
      { field: 'progressPercent', label: 'Avance', from: '10', to: '60' },
    ]);
  });

  it('renders a creation (no previous value) with an empty "from"', () => {
    expect(describeAuditChanges({ previousValue: null, newValue: { title: 'Created' } })).toEqual([
      { field: 'title', label: 'Título', from: '—', to: 'Created' },
    ]);
  });

  it('keeps fields that only exist on the previous side', () => {
    expect(
      describeAuditChanges({
        previousValue: { status: 'QA' },
        newValue: { strategy: 'KEEP_LOCAL' },
      }),
    ).toEqual([
      { field: 'strategy', label: 'Resolución', from: '—', to: 'Se conservó el valor de PM Hub' },
      { field: 'status', label: 'Estado', from: 'QA', to: '—' },
    ]);
  });

  it('returns nothing for an event without values', () => {
    expect(describeAuditChanges({ previousValue: null, newValue: null })).toEqual([]);
  });

  describe('names and words instead of ids and codes (Roadmap BUG-30)', () => {
    const names = new Map([
      ['actor-1', 'Ana García'],
      ['actor-2', 'Codex'],
      ['phase-1', 'Build'],
      ['task-1', 'Write the API'],
    ]);
    const shown = (
      previousValue: Record<string, unknown> | null,
      newValue: Record<string, unknown>,
    ) =>
      describeAuditChanges({ previousValue, newValue }, names).map(
        (change) => `${change.label}: ${change.from} → ${change.to}`,
      );

    it('names the person or agent an assignment went to', () => {
      expect(
        shown({ assigneeActorId: 'actor-1' }, { assigneeActorId: 'actor-2', status: 'ASIGNADA' }),
      ).toEqual(['Responsable: Ana García → Codex', 'Estado: — → ASIGNADA']);
    });

    it('names the phase and the parent of a task, and shows only the start of an id it cannot name', () => {
      expect(
        shown(null, {
          phaseId: 'phase-1',
          parentTaskId: 'task-1',
          epicId: '8e48231a-1111-2222-3333-444455556666',
        }),
      ).toEqual(['Fase: — → Build', 'Tarea superior: — → Write the API', 'Épica: — → 8e48231a…']);
    });

    it('says a sync run and its summary in Spanish', () => {
      expect(
        shown(null, {
          trigger: 'MANUAL',
          status: 'PARTIAL',
          tasksCreated: 1,
          conflictsRaised: 2,
          skippedCycles: [{ from: 'A-1', to: 'A-2' }],
        }),
      ).toEqual([
        'Disparador: — → Manual',
        'Estado: — → Con avisos',
        'Tareas creadas: — → 1',
        'Conflictos detectados: — → 2',
        'Dependencias en círculo sin enlazar: — → A-1 → A-2',
      ]);
    });

    it('says a conflict and its resolution without its id', () => {
      expect(shown(null, { conflictId: 'c-1', kind: 'CONCURRENT_FIELD_EDIT' })).toEqual([
        'Tipo: — → Edición simultánea',
      ]);
      expect(
        shown(
          { status: 'ASIGNADA' },
          {
            conflictId: 'c-1',
            strategy: 'KEEP_EXTERNAL',
            applied: { status: 'EN_DESARROLLO' },
            automatic: true,
          },
        ),
      ).toEqual([
        'Resolución: — → Se conservó el valor del documento',
        'Aplicado: — → Estado: EN DESARROLLO',
        'Automática: — → Sí',
        'Estado: ASIGNADA → —',
      ]);
    });

    it('leaves out an id that a name beside it already says', () => {
      expect(
        shown(null, {
          actorId: 'actor-1',
          displayName: 'Ana García',
          roleId: 'r-1',
          roleName: 'QA',
        }),
      ).toEqual(['Nombre: — → Ana García', 'Rol: — → QA']);
      expect(shown(null, { actorId: 'actor-2', kind: 'AI_AGENT' })).toEqual([
        'Persona o agente: — → Codex',
        'Tipo: — → Agente IA',
      ]);
    });

    it('says what a write-back wrote and what it put off, by field', () => {
      expect(
        shown(null, { trigger: 'FIELD_EDIT', fields: ['title', 'acceptanceCriteria'] }),
      ).toEqual([
        'Disparador: — → Edición de campos',
        'Campos: — → Título, Criterio de aceptación',
      ]);
      expect(shown(null, { trigger: 'CONFLICT_RESOLUTION', deferred: ['status'] })).toEqual([
        'Disparador: — → Resolución de un conflicto',
        'Aplazado: — → Estado',
      ]);
    });
  });
});

describe('unnamedReferences', () => {
  it('says whether a page names a piece of the hierarchy or a task that is not known yet', () => {
    const names = new Map([['phase-1', 'Build']]);
    expect(
      unnamedReferences([{ previousValue: null, newValue: { phaseId: 'phase-1' } }], names),
    ).toEqual({ hierarchy: false, tasks: false });
    expect(
      unnamedReferences(
        [{ previousValue: { epicId: 'epic-1' }, newValue: { dependsOnTaskId: 'task-9' } }],
        names,
      ),
    ).toEqual({ hierarchy: true, tasks: true });
  });
});

describe('formatAuditValue', () => {
  it('shows an em dash for empty values, Sí/No for booleans and an object field by field', () => {
    expect(formatAuditValue(null)).toBe('—');
    expect(formatAuditValue('')).toBe('—');
    expect(formatAuditValue({ title: 'x' })).toBe('Título: x');
    expect(formatAuditValue(false)).toBe('No');
    expect(formatAuditValue([])).toBe('—');
  });
});
