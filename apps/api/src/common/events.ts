import type { AuditOrigin } from '@prisma/client';

/**
 * Emitted once a write of tasks in the app has committed (`WriteBackService.inTransaction`), with `{ projectId }`:
 * what is derived from the tasks (a phase that is now complete) listens to it instead of every place that writes
 * one (Roadmap TASK-41). The other trigger is the synchronization's own `sync.completed`.
 */
export const TASKS_WRITTEN_EVENT = 'project.tasks-written';

/**
 * Emitted once a member's removal has committed and the open tasks they held are nobody's: the
 * synchronization writes that into their Roadmap rows (Roadmap BUG-29, GAP-63). An event, not a call,
 * because the synchronization module already depends, through the agents, on the project members'.
 */
export const MEMBER_TASKS_RELEASED_EVENT = 'project.member-tasks-released';

export interface MemberTasksReleasedEvent {
  projectId: string;
  /** The open tasks they held; `returnedToBacklog` marks those that went from ASIGNADA to PENDIENTE. */
  tasks: { id: string; returnedToBacklog: boolean }[];
  /** Every name a document may call the removed member by. */
  formerNames: string[];
  byActorId: string;
  origin: AuditOrigin;
}
