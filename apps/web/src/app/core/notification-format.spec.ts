import { describe, expect, it } from 'vitest';
import { describeNotification } from './notification-format.js';
import type { Notification } from './notifications.service.js';

function notification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: 'n1',
    actorId: 'a1',
    projectId: 'p1',
    type: 'CONFLICTS_DETECTED',
    payload: null,
    readAt: null,
    createdAt: '2026-09-15T09:00:00.000Z',
    ...overrides,
  };
}

describe('describeNotification (brief §29)', () => {
  it('pluralizes a multi-conflict sync', () => {
    expect(
      describeNotification(
        notification({ type: 'CONFLICTS_DETECTED', payload: { conflictsRaised: 3 } }),
      ),
    ).toBe('La sincronización encontró 3 conflictos por resolver');
  });

  it('does not pluralize a single conflict', () => {
    expect(
      describeNotification(
        notification({ type: 'CONFLICTS_DETECTED', payload: { conflictsRaised: 1 } }),
      ),
    ).toBe('La sincronización encontró 1 conflicto por resolver');
  });

  it('names the unreadable Roadmap entries (Roadmap BUG-05)', () => {
    expect(
      describeNotification(
        notification({
          type: 'ROADMAP_ENTRIES_INVALID',
          payload: {
            count: 2,
            entries: [
              { id: 'F1-T104', reason: 'x' },
              { id: 'F1-T105', reason: 'y' },
            ],
          },
        }),
      ),
    ).toBe('La sincronización no pudo leer 2 entradas del Roadmap: F1-T104, F1-T105');
    expect(
      describeNotification(
        notification({
          type: 'ROADMAP_ENTRIES_INVALID',
          payload: { count: 1, entries: [{ id: 'F1-T104' }] },
        }),
      ),
    ).toBe('La sincronización no pudo leer 1 entrada del Roadmap: F1-T104');
  });

  it('says what a sync took off the panels, by count (Roadmap GAP-80)', () => {
    const describeRemoval = (payload: Record<string, unknown>) =>
      describeNotification(notification({ type: 'ROADMAP_ROWS_REMOVED', payload }));

    expect(describeRemoval({ tasksRemoved: 3, structureRemoved: 0 })).toBe(
      'La sincronización quitó 3 tareas porque salieron del Roadmap: quedan en la lista como eliminadas',
    );
    expect(describeRemoval({ tasksRemoved: 1, structureRemoved: 2 })).toBe(
      'La sincronización quitó 1 tarea y 2 fases o épicas porque salieron del Roadmap: quedan en la lista como eliminadas',
    );
    expect(describeRemoval({ tasksRemoved: 0, structureRemoved: 1 })).toBe(
      'La sincronización quitó 1 fase o épica porque salió del Roadmap: queda en la lista como eliminada',
    );
  });

  it('surfaces the sync failure message', () => {
    expect(
      describeNotification(
        notification({ type: 'SYNC_FAILED', payload: { error: 'ENOENT: no such file' } }),
      ),
    ).toBe('Falló la sincronización: ENOENT: no such file');
  });

  it('says a sync failure the API words in Spanish (Roadmap BUG-22)', () => {
    expect(
      describeNotification(
        notification({
          type: 'SYNC_FAILED',
          payload: {
            error:
              "Could not read Roadmap.md or Agentslog.md from the project's docs folder (ENOENT) — check that the folder exists and holds them",
          },
        }),
      ),
    ).toBe(
      'Falló la sincronización: No se pudo leer Roadmap.md o Agentslog.md de la carpeta de documentos del proyecto (ENOENT): revisar que la carpeta exista y los tenga.',
    );
  });

  it('says what happened to a task the person holds (Roadmap GAP-36c)', () => {
    const about = (type: string, title?: string) =>
      describeNotification(notification({ type, payload: title ? { title } : {} }));

    expect(about('TASK_ASSIGNED', 'Write docs')).toBe('Te asignaron la tarea «Write docs»');
    expect(about('TASK_REASSIGNED', 'Write docs')).toBe(
      'La tarea «Write docs» pasó a otra persona',
    );
    expect(about('TASK_COMMENTED', 'Write docs')).toBe('Nuevo comentario en tu tarea «Write docs»');
    // A payload with no title never renders a hole.
    expect(about('TASK_ASSIGNED')).toBe('Te asignaron la tarea «sin título»');
  });

  describe('a task blocked or unblocked (Roadmap TASK-40)', () => {
    const blocked = (payload: Record<string, unknown>) =>
      describeNotification(notification({ type: 'TASK_BLOCKED', payload }));

    it('says the task was blocked, why, and what it needs', () => {
      expect(
        blocked({ title: 'Ship it', reason: 'Waiting for legal', neededDecision: 'PO decision' }),
      ).toBe('Tu tarea «Ship it» quedó bloqueada: Waiting for legal. Necesita: PO decision');
    });

    it('says only that it was blocked when the payload has no reason', () => {
      expect(blocked({ title: 'Ship it', reason: null, neededDecision: null })).toBe(
        'Tu tarea «Ship it» quedó bloqueada',
      );
    });

    it('says what it needs when there is no reason', () => {
      expect(blocked({ title: 'Ship it', neededDecision: 'PO decision' })).toBe(
        'Tu tarea «Ship it» quedó bloqueada. Necesita: PO decision',
      );
    });

    it('says the task is no longer blocked', () => {
      expect(
        describeNotification(
          notification({ type: 'TASK_UNBLOCKED', payload: { title: 'Ship it' } }),
        ),
      ).toBe('Tu tarea «Ship it» ya no está bloqueada');
    });

    it('never renders a hole when the payload has no title', () => {
      expect(blocked({})).toBe('Tu tarea «sin título» quedó bloqueada');
    });
  });

  describe('a phase completed (Roadmap TASK-41)', () => {
    const phase = (payload: Record<string, unknown>) =>
      describeNotification(notification({ type: 'PHASE_COMPLETED', payload }));

    it('says the phase is complete and all its tasks are done', () => {
      expect(phase({ phaseId: 'p1', name: 'Build' })).toBe(
        'Se completó la fase «Build»: todas sus tareas están terminadas',
      );
    });

    it('never renders a hole when the payload has no name', () => {
      expect(phase({})).toBe('Se completó la fase «sin nombre»: todas sus tareas están terminadas');
    });
  });

  describe('a periodic summary (Roadmap TASK-42)', () => {
    const summary = (payload: Record<string, unknown>) =>
      describeNotification(notification({ type: 'PERIOD_SUMMARY', payload }));

    it('says the period, the project and what is new, what needs a person first', () => {
      expect(
        summary({
          period: 'WEEKLY',
          projectName: 'Alpha',
          done: 3,
          blocked: 1,
          unblocked: 2,
          newScope: 4,
          conflicts: 5,
        }),
      ).toBe(
        'Resumen semanal de «Alpha»: 1 bloqueada, 5 conflictos nuevos, 2 desbloqueadas, 3 terminadas, 4 tareas nuevas',
      );
    });

    it('says a daily summary is daily', () => {
      expect(summary({ period: 'DAILY', projectName: 'Alpha', done: 1 })).toBe(
        'Resumen diario de «Alpha»: 1 terminada',
      );
    });

    it('leaves out what did not happen', () => {
      expect(summary({ period: 'DAILY', projectName: 'Alpha', newScope: 1, done: 0 })).toBe(
        'Resumen diario de «Alpha»: 1 tarea nueva',
      );
    });

    it('never renders a hole when the payload has no project name', () => {
      expect(summary({ period: 'WEEKLY', done: 2 })).toBe(
        'Resumen semanal de «sin nombre»: 2 terminadas',
      );
    });
  });

  it('falls back to the raw type for an unknown notification type, instead of rendering empty', () => {
    expect(describeNotification(notification({ type: 'SOMETHING_NEW', payload: {} }))).toBe(
      'SOMETHING_NEW',
    );
  });

  it('handles a null payload without throwing', () => {
    expect(describeNotification(notification({ type: 'SYNC_FAILED', payload: null }))).toBe(
      'Falló la sincronización: Error desconocido',
    );
  });
});
