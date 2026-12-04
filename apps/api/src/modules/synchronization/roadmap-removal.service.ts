import { Injectable } from '@nestjs/common';
import { AuditOrigin, Prisma, TaskStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service.js';
import { blockedStamp } from '../tasks/blocked-since.util.js';
import { statusStamp } from '../tasks/status-change.util.js';

type StoredTask = Prisma.TaskGetPayload<object>;

/** The reason the audit trail gives for a removal by the document. */
export const ROW_LEFT_REASON = 'its row left the Roadmap';

/**
 * Removing a task because its Roadmap row left with no closing entry, and bringing it back (Roadmap
 * GAP-77, ADR-041). What the document removed the document can give back, so nothing the task holds is
 * thrown away: its assignee, assignments, dependencies and comments stay with it, and what hangs from it
 * is only taken down, to be put up again when it returns.
 */
@Injectable()
export class RoadmapRemovalService {
  constructor(private readonly audit: AuditService) {}

  async remove(tx: Prisma.TransactionClient, task: StoredTask): Promise<void> {
    // A dependency on it is again only the reference the document wrote; the sync links it back when the task returns.
    await tx.taskDependency.updateMany({
      where: { dependsOnTaskId: task.id },
      data: { dependsOnTaskId: null, rawExternalRef: task.externalId! },
    });
    // No task is left under a parent nobody can see.
    const subtasks = await tx.task.findMany({
      where: { parentTaskId: task.id },
      select: { id: true },
    });
    const detachedSubtaskIds = subtasks.map((subtask) => subtask.id);
    await tx.task.updateMany({
      where: { id: { in: detachedSubtaskIds } },
      data: { parentTaskId: null },
    });
    await tx.task.update({
      where: { id: task.id },
      data: {
        deletedAt: new Date(),
        removalCause: 'ROADMAP',
        roadmapTable: null,
        ...blockedStamp(task.roadmapTable, null),
      },
    });
    await this.audit.record(
      {
        projectId: task.projectId,
        entityType: 'Task',
        entityId: task.id,
        operation: 'DELETE',
        origin: 'SYNC',
        previousValue: {
          externalId: task.externalId,
          title: task.title,
          status: task.status,
          roadmapTable: task.roadmapTable,
        },
        newValue: {
          reason: ROW_LEFT_REASON,
          ...(detachedSubtaskIds.length > 0 ? { detachedSubtaskIds } : {}),
        },
      },
      tx,
    );
  }

  /**
   * Puts a task the document removed back into every view, as it was. It has no table yet: the sync gives
   * it the one of the row it finds, and reconciles that row onto it from scratch.
   */
  async restore(
    tx: Prisma.TransactionClient,
    task: StoredTask,
    by: { origin: AuditOrigin; actorId?: string },
  ): Promise<StoredTask> {
    const assignment = await this.assignmentOnReturn(tx, task);
    const parent = task.parentTaskId
      ? await tx.task.findUnique({
          where: { id: task.parentTaskId },
          select: { deletedAt: true },
        })
      : null;
    const restored = await tx.task.update({
      where: { id: task.id },
      data: {
        deletedAt: null,
        removalCause: null,
        lastSyncedContentHash: null,
        // What blocked it is what its row says now, if it still says anything.
        blockedReason: null,
        neededDecision: null,
        ...assignment,
        ...(assignment.status
          ? statusStamp(task.status, assignment.status)
          : {}),
        ...(parent?.deletedAt ? { parentTaskId: null } : {}),
      },
    });
    await this.audit.record(
      {
        projectId: task.projectId,
        actorId: by.actorId ?? null,
        entityType: 'Task',
        entityId: task.id,
        operation: 'RESTORE',
        origin: by.origin,
        previousValue: { removalCause: task.removalCause },
        newValue: { externalId: task.externalId, status: restored.status },
      },
      tx,
    );
    await this.reattachSubtasks(tx, restored);
    return restored;
  }

  /**
   * Who holds the task when it returns: the same assignee, unless they can no longer be one, in which case
   * an unfinished task is nobody's again. A retirement as a phase or an epic ended the assignment; it is
   * opened again.
   */
  private async assignmentOnReturn(
    tx: Prisma.TransactionClient,
    task: StoredTask,
  ): Promise<{ assigneeActorId?: null; status?: TaskStatus }> {
    const actorId = task.assigneeActorId;
    if (!actorId) {
      return {};
    }
    const member = await tx.projectMember.findUnique({
      where: { projectId_actorId: { projectId: task.projectId, actorId } },
      include: { actor: { select: { isActive: true } } },
    });
    if (
      task.status !== TaskStatus.TERMINADA &&
      !(member?.isActive && member.actor.isActive)
    ) {
      await tx.taskAssignment.updateMany({
        where: { taskId: task.id, unassignedAt: null },
        data: { unassignedAt: new Date() },
      });
      return {
        assigneeActorId: null,
        ...(task.status === TaskStatus.ASIGNADA
          ? { status: TaskStatus.PENDIENTE }
          : {}),
      };
    }
    const open = await tx.taskAssignment.count({
      where: { taskId: task.id, unassignedAt: null },
    });
    if (open === 0) {
      await tx.taskAssignment.create({
        data: {
          taskId: task.id,
          actorId,
          assignedByActorId: actorId,
          reason: 'Restored with its Roadmap entry',
        },
      });
    }
    return {};
  }

  /** The subtasks its removal took from it go back under it, except one that has another parent by now. */
  private async reattachSubtasks(
    tx: Prisma.TransactionClient,
    task: StoredTask,
  ): Promise<void> {
    const removal = await tx.auditEvent.findFirst({
      where: { entityType: 'Task', entityId: task.id, operation: 'DELETE' },
      orderBy: { occurredAt: 'desc' },
      select: { newValue: true },
    });
    const detached =
      (removal?.newValue as { detachedSubtaskIds?: string[] } | null)
        ?.detachedSubtaskIds ?? [];
    if (detached.length === 0) {
      return;
    }
    // One of them may sit above this task by now: putting it below as well would close a loop.
    const above = new Set<string>();
    let parentId = task.parentTaskId;
    while (parentId && !above.has(parentId)) {
      above.add(parentId);
      const parent: { parentTaskId: string | null } | null =
        await tx.task.findUnique({
          where: { id: parentId },
          select: { parentTaskId: true },
        });
      parentId = parent?.parentTaskId ?? null;
    }
    await tx.task.updateMany({
      where: {
        id: { in: detached.filter((id) => !above.has(id)) },
        parentTaskId: null,
      },
      data: { parentTaskId: task.id },
    });
  }
}
