import { missingPermissionText } from './api-messages.js';
import {
  LEGAL_NEXT_STATUSES,
  isDraggableTransition,
  statusLabel,
  transitionPermission,
} from './task-status-policy.js';
import type { TaskCard, TaskStatus } from './tasks.service.js';

/**
 * Why the board does not move `card` to the column `to`, or null when it may
 * (Roadmap BUG-24, BUG-25). A card that comes back always says why: a move the
 * policy has no rule for, one that is not made by dragging, or one the
 * person's role lacks the permission for. The API checks the same again.
 */
export function dropRefusal(
  card: Pick<TaskCard, 'status' | 'externalId'>,
  to: TaskStatus,
  permissions: readonly string[],
): string | null {
  const from = card.status;
  if (from === to) {
    return null;
  }
  const name = card.externalId ?? 'La tarea';
  if (to === 'ASIGNADA') {
    return `${name} no se puede asignar arrastrándola: se asigna desde su detalle, con "Asignar a".`;
  }
  if (to === 'PENDIENTE') {
    return `${name} no puede volver a PENDIENTE arrastrándola: se hace desde su detalle.`;
  }
  if (!LEGAL_NEXT_STATUSES[from].includes(to)) {
    if (from === 'PENDIENTE') {
      return `${name} está en PENDIENTE y no puede pasar a ${statusLabel(to)}: primero hay que asignarla, desde su detalle.`;
    }
    const options = LEGAL_NEXT_STATUSES[from]
      .filter((next) => isDraggableTransition(from, next))
      .map(statusLabel);
    return options.length > 0
      ? `${name} no puede pasar de ${statusLabel(from)} a ${statusLabel(to)}: desde ${statusLabel(from)} solo puede ir a ${options.join(' o ')}.`
      : `${name} no puede pasar de ${statusLabel(from)} a ${statusLabel(to)}.`;
  }
  const key = transitionPermission(from, to);
  return key === null || permissions.includes(key) ? null : missingPermissionText(key);
}
