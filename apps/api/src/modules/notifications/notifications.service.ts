import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Prisma, SummaryFrequency, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { netBlockedMoves } from '../tasks/blocked-since.util.js';
import { NotificationsGateway } from '../realtime/notifications.gateway.js';

interface SyncCompletedPayload {
  projectId: string;
  syncRunId: string;
  conflictsRaised: number;
  /** Roadmap entries sync could not read — only when that set changed since the previous run (Roadmap BUG-05). */
  entryErrors?: { id: string; reason: string }[];
  /** Tasks, and phases and epics, the run removed because their Roadmap line left (Roadmap GAP-80). */
  tasksRemoved?: number;
  structureRemoved?: number;
  /** Undefined for a SCHEDULED run — nobody to exclude. */
  requesterActorId?: string;
}

interface SyncFailedPayload {
  projectId: string;
  syncRunId: string;
  trigger: string;
  error: string;
  requesterActorId?: string;
}

interface TaskAssignedPayload {
  projectId: string;
  taskId: string;
  title: string;
  externalId: string | null;
  assigneeActorId: string;
  previousAssigneeActorId: string | null;
  byActorId: string;
}

interface TaskCommentedPayload {
  projectId: string;
  taskId: string;
  title: string;
  assigneeActorId: string | null;
  authorActorId: string;
  commentId: string;
}

/**
 * Subscribes to domain events (docs/architecture.md "side effects that may
 * lag... hang off event-emitter events, without touching business logic").
 * Pushed live over `NotificationsGateway` when the recipient has an open
 * socket (Roadmap GAP-26); the REST list stays authoritative either way, so
 * a client that never connects (or missed the push) still sees it next poll.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: NotificationsGateway,
  ) {}

  /** What the person chose about being notified (Roadmap TASK-42). */
  async preferencesOf(
    actorId: string,
  ): Promise<{ summaryFrequency: SummaryFrequency }> {
    const actor = await this.prisma.actor.findUniqueOrThrow({
      where: { id: actorId },
      select: { summaryFrequency: true },
    });
    return actor;
  }

  /** The person's own, only: how often they are sent the summary of what changed. */
  async setSummaryFrequency(
    actorId: string,
    summaryFrequency: SummaryFrequency,
  ): Promise<{ summaryFrequency: SummaryFrequency }> {
    return this.prisma.actor.update({
      where: { id: actorId },
      data: { summaryFrequency },
      select: { summaryFrequency: true },
    });
  }

  findAllForActor(actorId: string) {
    return this.prisma.notification.findMany({
      where: { actorId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /** Marks every unread notification of the caller as read; nobody else's are touched. Idempotent — a second call marks none. */
  async markAllRead(actorId: string): Promise<{ count: number }> {
    return this.prisma.notification.updateMany({
      where: { actorId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  /** Idempotent, and scoped to the caller's own notifications — 404 rather than leaking whether another actor's id exists. */
  async markRead(id: string, actorId: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });
    if (!notification || notification.actorId !== actorId) {
      throw new NotFoundException('No such notification');
    }
    if (notification.readAt) {
      return notification;
    }
    return this.prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
    });
  }

  /** One notification per conflict-raising sync run — not per conflict, so a member sees "3 conflicts" once rather than 3 separate rows. Likewise one per *change* in the set of unreadable Roadmap entries. */
  @OnEvent('sync.completed')
  async handleSyncCompleted(payload: SyncCompletedPayload): Promise<void> {
    if (payload.conflictsRaised > 0) {
      await this.notifyProjectMembers(
        payload.projectId,
        'CONFLICTS_DETECTED',
        {
          syncRunId: payload.syncRunId,
          conflictsRaised: payload.conflictsRaised,
        },
        payload.requesterActorId,
      );
    }
    const entryErrors = payload.entryErrors ?? [];
    if (entryErrors.length > 0) {
      await this.notifyProjectMembers(
        payload.projectId,
        'ROADMAP_ENTRIES_INVALID',
        {
          syncRunId: payload.syncRunId,
          count: entryErrors.length,
          // A few are enough to know where to look; the sync run lists them all.
          entries: entryErrors
            .slice(0, 5)
            .map(({ id, reason }) => ({ id, reason })),
        },
        payload.requesterActorId,
      );
    }
    const tasksRemoved = payload.tasksRemoved ?? 0;
    const structureRemoved = payload.structureRemoved ?? 0;
    if (tasksRemoved + structureRemoved > 0) {
      // One for the run, however many it removed: they are listed as removed, and a bad merge that drops
      // rows is what somebody has to notice (Roadmap GAP-80).
      await this.notifyProjectMembers(
        payload.projectId,
        'ROADMAP_ROWS_REMOVED',
        { syncRunId: payload.syncRunId, tasksRemoved, structureRemoved },
        payload.requesterActorId,
      );
    }
    await this.notifyBlockedMoves(payload);
  }

  /**
   * Tells a task's assignee that a sync put it into the Blocked table, or took it out for another one (Roadmap
   * TASK-40). It reads the audit events of the run, so none of the places that write the table has to say it; the
   * person who ran the sync is not told of their own change, and a task nobody holds tells nobody.
   */
  private async notifyBlockedMoves(
    payload: SyncCompletedPayload,
  ): Promise<void> {
    try {
      const run = await this.prisma.syncRun.findUnique({
        where: { id: payload.syncRunId },
        select: { startedAt: true, finishedAt: true },
      });
      if (!run) {
        return;
      }
      const changes = await this.prisma.auditEvent.findMany({
        where: {
          projectId: payload.projectId,
          entityType: 'Task',
          operation: 'ROADMAP_TABLE_CHANGE',
          origin: 'SYNC',
          occurredAt: { gte: run.startedAt, lte: run.finishedAt ?? new Date() },
        },
        orderBy: { occurredAt: 'asc' },
        select: { entityId: true, previousValue: true, newValue: true },
      });
      const moves = netBlockedMoves(changes);
      if (moves.size === 0) {
        return;
      }
      const tasks = await this.prisma.task.findMany({
        where: {
          id: { in: [...moves.keys()] },
          deletedAt: null,
          status: { not: TaskStatus.TERMINADA },
          assigneeActorId: { not: null },
        },
        select: {
          id: true,
          externalId: true,
          title: true,
          assigneeActorId: true,
          blockedReason: true,
          neededDecision: true,
        },
      });
      for (const task of tasks) {
        const assignee = task.assigneeActorId;
        const move = moves.get(task.id);
        if (!assignee || !move || assignee === payload.requesterActorId) {
          continue;
        }
        const details = {
          taskId: task.id,
          externalId: task.externalId,
          title: task.title,
          syncRunId: payload.syncRunId,
        };
        await this.notifyActors(
          [assignee],
          payload.projectId,
          move === 'BLOCKED' ? 'TASK_BLOCKED' : 'TASK_UNBLOCKED',
          move === 'BLOCKED'
            ? {
                ...details,
                reason: task.blockedReason,
                neededDecision: task.neededDecision,
              }
            : details,
        );
      }
    } catch (error) {
      this.logger.error(
        `Could not notify the blocked moves of sync run ${payload.syncRunId}: ${String(error)}`,
      );
    }
  }

  @OnEvent('sync.failed')
  async handleSyncFailed(payload: SyncFailedPayload): Promise<void> {
    await this.notifyProjectMembers(
      payload.projectId,
      'SYNC_FAILED',
      {
        syncRunId: payload.syncRunId,
        trigger: payload.trigger,
        error: payload.error,
      },
      payload.requesterActorId,
    );
  }

  /**
   * Tells the new assignee a task was given to them, and the previous one it was
   * taken from them — an agent finds out what it was assigned, a person finds
   * out what moved (Roadmap GAP-36c). Nobody is told about their own action.
   */
  @OnEvent('task.assigned')
  async handleTaskAssigned(payload: TaskAssignedPayload): Promise<void> {
    const details = {
      taskId: payload.taskId,
      title: payload.title,
      externalId: payload.externalId,
      byActorId: payload.byActorId,
    };
    if (payload.assigneeActorId !== payload.byActorId) {
      await this.notifyActors(
        [payload.assigneeActorId],
        payload.projectId,
        'TASK_ASSIGNED',
        details,
      );
    }
    const previous = payload.previousAssigneeActorId;
    if (
      previous &&
      previous !== payload.assigneeActorId &&
      previous !== payload.byActorId
    ) {
      await this.notifyActors(
        [previous],
        payload.projectId,
        'TASK_REASSIGNED',
        details,
      );
    }
  }

  /** A comment on a task tells whoever holds it, unless they wrote it. */
  @OnEvent('task.commented')
  async handleTaskCommented(payload: TaskCommentedPayload): Promise<void> {
    if (
      !payload.assigneeActorId ||
      payload.assigneeActorId === payload.authorActorId
    ) {
      return;
    }
    await this.notifyActors(
      [payload.assigneeActorId],
      payload.projectId,
      'TASK_COMMENTED',
      {
        taskId: payload.taskId,
        title: payload.title,
        commentId: payload.commentId,
        authorActorId: payload.authorActorId,
      },
    );
  }

  /** The named actors, only if they are still active members of the project. */
  async notifyActors(
    actorIds: string[],
    projectId: string,
    type: string,
    payload: Prisma.InputJsonValue,
  ): Promise<void> {
    const members = await this.prisma.projectMember.findMany({
      where: {
        projectId,
        isActive: true,
        actorId: { in: actorIds },
        actor: { isActive: true },
      },
      select: { actorId: true },
    });
    await this.deliver(members, projectId, type, payload);
  }

  /** Never notifies whoever directly triggered this run — a manual "Sync now" already returned its own result in the response. */
  /** Every active member of the project, except the one named: a notification each (the change of who is told is a decision of the caller). */
  async notifyProjectMembers(
    projectId: string,
    type: string,
    payload: Prisma.InputJsonValue,
    excludeActorId?: string,
  ): Promise<void> {
    let members: { actorId: string }[];
    try {
      members = await this.prisma.projectMember.findMany({
        where: {
          projectId,
          isActive: true,
          actor: { isActive: true },
          ...(excludeActorId ? { actorId: { not: excludeActorId } } : {}),
        },
        select: { actorId: true },
      });
    } catch (error) {
      this.logger.error(
        `Failed to find the members to notify for project ${projectId}: ${String(error)}`,
      );
      return;
    }
    await this.deliver(members, projectId, type, payload);
  }

  /** Saves one notification per recipient, then pushes the live signal to each. */
  private async deliver(
    members: { actorId: string }[],
    projectId: string,
    type: string,
    payload: Prisma.InputJsonValue,
  ): Promise<void> {
    if (members.length === 0) {
      return;
    }
    try {
      await this.prisma.notification.createMany({
        data: members.map((m) => ({
          actorId: m.actorId,
          projectId,
          type,
          payload,
        })),
      });
    } catch (error) {
      this.logger.error(
        `Failed to create ${type} notifications for project ${projectId}: ${String(error)}`,
      );
      return;
    }

    // Isolated from the persistence try/catch above: a push failure (dead
    // socket, actor lookup hiccup) must never be logged as if the
    // notifications themselves failed to save — they didn't.
    await Promise.all(
      members.map((m) =>
        this.gateway
          .pushToActor(m.actorId, { type: 'notifications.changed' })
          .catch((error: unknown) => {
            this.logger.error(
              `Failed to push realtime notification to actor ${m.actorId}: ${String(error)}`,
            );
          }),
      ),
    );
  }
}
