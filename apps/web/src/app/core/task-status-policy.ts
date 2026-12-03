import { TaskStatus } from './tasks.service.js';

export const KANBAN_STATUSES: TaskStatus[] = [
  'PENDIENTE',
  'ASIGNADA',
  'EN_DESARROLLO',
  'QA',
  'TERMINADA',
];

/** Kanban status values are already Spanish domain terms (ADR-002, written verbatim into the Roadmap); only the separator changes for display. */
export function statusLabel(status: string): string {
  return status.replace('_', ' ');
}

/**
 * Mirrors apps/api/src/modules/tasks/task-status-policy.ts — which
 * transitions are legal, for showing/allowing the right controls. The
 * server re-validates and is the actual source of truth.
 */
export const LEGAL_NEXT_STATUSES: Record<TaskStatus, TaskStatus[]> = {
  PENDIENTE: ['ASIGNADA'],
  ASIGNADA: ['PENDIENTE', 'EN_DESARROLLO'],
  EN_DESARROLLO: ['QA', 'ASIGNADA'],
  QA: ['TERMINADA', 'EN_DESARROLLO'],
  TERMINADA: ['EN_DESARROLLO', 'QA'],
};

/**
 * The permission each legal move needs — mirrors the `requiredPermission` of
 * every rule of apps/api TASK_STATUS_TRANSITIONS, so the board and the task
 * page offer only the moves the person's role can make (Roadmap BUG-25). The
 * API checks it again; a move missing here is refused by both.
 */
export const TRANSITION_PERMISSIONS: Record<TaskStatus, Partial<Record<TaskStatus, string>>> = {
  PENDIENTE: { ASIGNADA: 'task.assign' },
  ASIGNADA: { PENDIENTE: 'task.assign', EN_DESARROLLO: 'task.status.transition' },
  EN_DESARROLLO: { QA: 'task.status.transition', ASIGNADA: 'task.status.transition' },
  QA: { TERMINADA: 'task.qa.approve', EN_DESARROLLO: 'task.qa.reject' },
  TERMINADA: { EN_DESARROLLO: 'task.reopen', QA: 'task.reopen' },
};

/** The permission moving a task from `from` to `to` needs, or null for a move the policy has no rule for. */
export function transitionPermission(from: TaskStatus, to: TaskStatus): string | null {
  return TRANSITION_PERMISSIONS[from][to] ?? null;
}

/** Whether these permissions may move a task from `from` to `to`: a legal move whose key they hold. */
export function canTransition(
  from: TaskStatus,
  to: TaskStatus,
  permissions: readonly string[],
): boolean {
  const key = transitionPermission(from, to);
  return key !== null && permissions.includes(key);
}

/** The moves of the board (drags), whatever the status: holding none of their keys, a card cannot be picked up. */
const DRAG_PERMISSIONS = new Set(
  KANBAN_STATUSES.flatMap((from) =>
    KANBAN_STATUSES.filter((to) => isDraggableTransition(from, to)).map(
      (to) => TRANSITION_PERMISSIONS[from][to]!,
    ),
  ),
);

/** Whether these permissions allow any move the board makes by dragging. */
export function canDragAny(permissions: readonly string[]): boolean {
  return permissions.some((key) => DRAG_PERMISSIONS.has(key));
}

/**
 * The permission changing the assignee needs (brief §7): `task.assign`, or
 * `task.reassign.locked` while the task is EN_DESARROLLO — mirrors apps/api
 * permissionForAssigneeChange.
 */
export function assignPermission(status: TaskStatus): string {
  return status === 'EN_DESARROLLO' ? 'task.reassign.locked' : 'task.assign';
}

export function canAssign(status: TaskStatus, permissions: readonly string[]): boolean {
  return permissions.includes(assignPermission(status));
}

/**
 * Kanban board drag targets (FASE-09 scope): PENDIENTE and ASIGNADA are not
 * drop targets — PENDIENTE<-ASIGNADA means "unassign" and
 * PENDIENTE->ASIGNADA needs an assignee picked, both better done as a
 * deliberate action in Task Detail than an implicit drag. Every other
 * legal transition (moving work forward through the board, QA
 * rejection, reopening a done task) is draggable.
 */
export function isDraggableTransition(from: TaskStatus, to: TaskStatus): boolean {
  if (to === 'PENDIENTE' || to === 'ASIGNADA') {
    return false;
  }
  return LEGAL_NEXT_STATUSES[from].includes(to);
}
