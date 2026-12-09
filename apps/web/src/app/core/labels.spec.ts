import { describe, expect, it } from 'vitest';
import { label } from './labels';

describe('label (Roadmap UX-03a)', () => {
  it('names the values the API sends, in Spanish, for every dictionary', () => {
    expect(label('operation', 'COMPLETE_VIA_ROADMAP_REMOVAL')).toBe(
      'Completada al salir del Roadmap',
    );
    expect(label('operation', 'SYNC_RUN')).toBe('Sincronización');
    expect(label('origin', 'UI')).toBe('Aplicación');
    expect(label('entity', 'ProjectMember')).toBe('Miembro');
    expect(label('conflictKind', 'CONCURRENT_FIELD_EDIT')).toBe('Edición simultánea');
    expect(label('resolution', 'KEEP_LOCAL')).toBe('se conservó el valor de PM Hub');
    expect(label('revisionSource', 'SYNC')).toBe('Sincronización');
    expect(label('revisionSource', 'API')).toBe('API');
    expect(label('documentKind', 'AGENTS_RULES')).toBe('Reglas para agentes');
    expect(label('roadmapTable', 'NEAR_TERM')).toBe('Próximamente');
    expect(label('priority', 'HIGH')).toBe('Alta');
    expect(label('entryType', 'GAP')).toBe('Carencia');
    // A type a project made up is still readable.
    expect(label('entryType', 'RESEARCH')).toBe('Research');
    expect(label('field', 'externalId')).toBe('ID del Roadmap');
    expect(label('field', 'acceptanceCriteria')).toBe('Criterio de aceptación');
    expect(label('ledgerState', 'IN_PROGRESS')).toBe('En curso');
  });

  it('reads a code nobody has named as a sentence, never as SCREAMING_SNAKE', () => {
    expect(label('operation', 'SOMETHING_NEW_HAPPENED')).toBe('Something new happened');
    expect(label('origin', 'ROBOT')).toBe('Robot');
    // camelCase field names too: never `Externalid`.
    expect(label('field', 'lastSyncedAt')).toBe('Last synced at');
  });

  it('reads an empty value as a dash', () => {
    expect(label('priority', null)).toBe('—');
    expect(label('priority', undefined)).toBe('—');
    expect(label('origin', '')).toBe('—');
  });

  it('never leaves a dictionary value in code form (no underscores, no all-caps words)', () => {
    const samples: [Parameters<typeof label>[0], string][] = [
      ['operation', 'WRITE_BACK_DEFERRED'],
      ['operation', 'ROLE_PERMISSIONS_UPDATE'],
      ['conflictKind', 'ROADMAP_ROW_DISAPPEARED_NO_TERMINAL_LOG'],
      ['conflictKind', 'QA_APPROVAL_REQUIRED'],
      ['ledgerState', 'REASSIGNED'],
    ];
    for (const [kind, code] of samples) {
      expect(label(kind, code)).not.toMatch(/[A-Z]{3,}|_/);
    }
  });
});

describe('the keys of an audit event (Roadmap BUG-30)', () => {
  /** Every key the API was seen writing into an AuditEvent's previous or new value (api e2e database, 2026-11-24). */
  const AUDIT_KEYS =
    'acceptanceCriteria actorId aliases apiKeyChanged apiKeyId apiKeyRemoved applied assigneeActorId assigneesUpdated automatic avatarUrl blockedReason blockedSince body completedViaRemoval config conflictId conflictsClosed conflictsRaised deferred deletedAt detachedEpicIds detachedSubtaskIds detachedTaskIds detachedTemplateIds dependenciesLinked dependenciesRemoved dependsOnTaskId description displayName docsPath documentsChanged dueDate email enabled entries entryErrors epicId error estimatedDate expiresAt externalId fields importedFromLedger instantCloseMinutes isActive kind leadActorId ledgerName ledgerQaHandoff model name neededDecision note order ownerClaimedAt parentTaskId permissionKeys phaseId placementsChanged prefix priority progressPercent progressRollupStrategy provider providerType qaApprovalRequired rawExternalRef rawOwner reason repoUrl reviewerActorId revokedAt roadmapTable roleId roleName rowRemoved scope skippedCycles sourceOrigin stageRole stagesDerived staleAfterHours startDate status strategy structuralTasksRetired structureRemoved structureRestored structureSynced syncIntervalMinutes tableChanged tasksCreated tasksUpdated templateId title trigger wipLimitAgent wipLimitDevelopment wipLimitQa'.split(
      ' ',
    );
  /** What `label` falls back to for a key nobody named: the key itself, in English words. */
  const humanized = (key: string) => {
    const spaced = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
  };

  it('names each of them in Spanish, never by the fallback', () => {
    const unnamed = AUDIT_KEYS.filter(
      (key) =>
        label('field', key) === humanized(key) &&
        !['Email', 'Error', 'ID'].includes(label('field', key)),
    );
    expect(unnamed).toEqual([]);
  });
});
