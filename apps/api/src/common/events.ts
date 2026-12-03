import type { AuditOrigin } from '@prisma/client';

/**
 * Emitted once a write of tasks in the app has committed (`WriteBackService.inTransaction`), with `{ projectId }`:
 * what is derived from the tasks (a phase that is now complete) listens to it instead of every place that writes
 * one (Roadmap TASK-41). The other trigger is the synchronization's own `sync.completed`.
 */
export const TASKS_WRITTEN_EVENT = 'project.tasks-written';

/**
 * Emitted once a member's removal has committed and their ASIGNADA tasks went back to PENDIENTE: the
 * synchronization writes that into their Roadmap rows (Roadmap BUG-29). An event, not a call, because
 * the synchronization module already depends, through the agents, on the project members'.
 */
export const TASKS_RETURNED_TO_BACKLOG_EVENT =
  'project.tasks-returned-to-backlog';

export interface TasksReturnedToBacklogEvent {
  projectId: string;
  taskIds: string[];
  byActorId: string;
  origin: AuditOrigin;
}
