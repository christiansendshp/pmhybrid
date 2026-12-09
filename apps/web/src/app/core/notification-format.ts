import { translateApiMessage } from './api-messages.js';
import type { Notification } from './notifications.service.js';

/** The task a notification is about, or a neutral word when the payload does not say. */
function taskTitle(payload: Record<string, unknown>): string {
  return typeof payload['title'] === 'string' && payload['title'] ? payload['title'] : 'sin título';
}

const count = (payload: Record<string, unknown>, key: string): number =>
  typeof payload[key] === 'number' ? payload[key] : 0;

/** "3 terminadas", "1 bloqueada": the kinds of news that have something, as the summary lists them. */
function summaryParts(payload: Record<string, unknown>): string[] {
  const part = (key: string, one: string, many: string): string[] => {
    const n = count(payload, key);
    return n === 0 ? [] : [n === 1 ? `1 ${one}` : `${n} ${many}`];
  };
  return [
    ...part('blocked', 'bloqueada', 'bloqueadas'),
    ...part('conflicts', 'conflicto nuevo', 'conflictos nuevos'),
    ...part('unblocked', 'desbloqueada', 'desbloqueadas'),
    ...part('done', 'terminada', 'terminadas'),
    ...part('newScope', 'tarea nueva', 'tareas nuevas'),
  ];
}

/** "Resumen semanal de «Alpha»: 1 bloqueada, 3 terminadas" (Roadmap TASK-42). */
function summarySentence(payload: Record<string, unknown>): string {
  const period = payload['period'] === 'DAILY' ? 'diario' : 'semanal';
  const name =
    typeof payload['projectName'] === 'string' && payload['projectName']
      ? payload['projectName']
      : 'sin nombre';
  return `Resumen ${period} de «${name}»: ${summaryParts(payload).join(', ')}`;
}

/** A short, human sentence for a notification's type + payload (brief §29). Unknown types fall back to the raw type string, so a new backend event never renders as empty. */
export function describeNotification(notification: Notification): string {
  const payload = notification.payload ?? {};
  switch (notification.type) {
    case 'CONFLICTS_DETECTED': {
      const count =
        typeof payload['conflictsRaised'] === 'number' ? payload['conflictsRaised'] : '';
      return `La sincronización encontró ${count} conflicto${count === 1 ? '' : 's'} por resolver`;
    }
    case 'SYNC_FAILED': {
      // The run's own reason, in Spanish where it is one of the API's sentences (Roadmap BUG-22).
      const error =
        typeof payload['error'] === 'string' && payload['error']
          ? translateApiMessage(payload['error'])
          : 'Error desconocido';
      return `Falló la sincronización: ${error}`;
    }
    case 'ROADMAP_ENTRIES_INVALID': {
      const count = typeof payload['count'] === 'number' ? payload['count'] : 0;
      const entries = Array.isArray(payload['entries']) ? payload['entries'] : [];
      const ids = entries
        .map((entry) => (entry as { id?: unknown } | null)?.id)
        .filter((id): id is string => typeof id === 'string');
      const listed = ids.length > 0 ? `: ${ids.join(', ')}` : '';
      return `La sincronización no pudo leer ${count === 1 ? '1 entrada' : `${count} entradas`} del Roadmap${listed}`;
    }
    case 'ROADMAP_ROWS_REMOVED': {
      const tasks = count(payload, 'tasksRemoved');
      const structure = count(payload, 'structureRemoved');
      const parts = [
        tasks > 0 ? (tasks === 1 ? '1 tarea' : `${tasks} tareas`) : '',
        structure > 0 ? (structure === 1 ? '1 fase o épica' : `${structure} fases o épicas`) : '',
      ].filter(Boolean);
      const what = parts.length > 0 ? parts.join(' y ') : 'filas';
      // Both a task and a phase or epic are feminine, so one grammar covers whatever left.
      return tasks + structure === 1
        ? `La sincronización quitó ${what} porque salió del Roadmap: queda en la lista como eliminada`
        : `La sincronización quitó ${what} porque salieron del Roadmap: quedan en la lista como eliminadas`;
    }
    case 'TASK_ASSIGNED':
      return `Te asignaron la tarea «${taskTitle(payload)}»`;
    case 'TASK_REASSIGNED':
      return `La tarea «${taskTitle(payload)}» pasó a otra persona`;
    case 'TASK_BLOCKED': {
      const reason =
        typeof payload['reason'] === 'string' && payload['reason'] ? `: ${payload['reason']}` : '';
      const needed =
        typeof payload['neededDecision'] === 'string' && payload['neededDecision']
          ? `. Necesita: ${payload['neededDecision']}`
          : '';
      return `Tu tarea «${taskTitle(payload)}» quedó bloqueada${reason}${needed}`;
    }
    case 'PERIOD_SUMMARY':
      return summarySentence(payload);
    case 'PHASE_COMPLETED': {
      const name =
        typeof payload['name'] === 'string' && payload['name'] ? payload['name'] : 'sin nombre';
      return `Se completó la fase «${name}»: todas sus tareas están terminadas`;
    }
    case 'TASK_UNBLOCKED':
      return `Tu tarea «${taskTitle(payload)}» ya no está bloqueada`;
    case 'TASK_COMMENTED':
      return `Nuevo comentario en tu tarea «${taskTitle(payload)}»`;
    default:
      return notification.type;
  }
}
