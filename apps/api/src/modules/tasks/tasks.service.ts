import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { TaskStatus } from '@pmhybrid/shared-types';
import type { AuditOrigin, Prisma } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PermissionsResolverService } from '../../common/permissions-resolver.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService, diffFields } from '../audit/audit.service.js';
import { RoadmapRemovalService } from '../synchronization/roadmap-removal.service.js';
import {
  type RoadmapFieldEdit,
  WriteBackService,
} from '../synchronization/write-back.service.js';
import {
  afterPosition,
  decodeCursor,
  DEFAULT_PAGE_SIZE,
  pageOf,
} from '../../common/pagination.js';
import { completedAtFor } from './completion-date.util.js';
import { InstantCloseService } from './instant-close.service.js';
import { statusStamp } from './status-change.util.js';
import { buildDependencyGraph, wouldCloseCycle } from './dependency-graph.js';
import { AddDependencyDto } from './dto/add-dependency.dto.js';
import { CreateTaskDto } from './dto/create-task.dto.js';
import {
  IDEMPOTENCY_WINDOW_MS,
  requestFingerprint,
} from './idempotency.util.js';
import { UpdateTaskDto } from './dto/update-task.dto.js';
import { ProgressRollupService } from './progress-rollup.service.js';
import {
  findTransitionRule,
  isAssigneeLocked,
  REASSIGN_LOCKED_PERMISSION,
  STALE_TASK_MESSAGE,
} from './task-status-policy.js';
import { PERMISSIONS } from '@pmhybrid/shared-types';
import {
  personTitleData,
  sourceTitleOf,
} from '../title-normalization/title-state.util.js';

/** One page of the task list (Roadmap IMPROVEMENT-01d3). */
export interface TaskPage {
  limit?: number;
  cursor?: string;
}

export interface TaskListFilters {
  phaseId?: string;
  epicId?: string;
  status?: TaskStatus;
  assigneeActorId?: string;
}

interface HierarchyRefs {
  phaseId?: string | null;
  epicId?: string | null;
  templateId?: string | null;
  parentTaskId?: string | null;
}

/** A PATCH body as it arrives: `undefined` leaves a field alone, `null` clears it. */
type TaskPatch = { [K in keyof UpdateTaskDto]?: UpdateTaskDto[K] | null };

const HIERARCHY_FIELDS = [
  'phaseId',
  'epicId',
  'templateId',
  'parentTaskId',
] as const;
const DATE_FIELDS = ['startDate', 'estimatedDate', 'dueDate'] as const;

/** What a board card needs read with each task. */
/** Who a card names as its assignee, with the model of an agent (Roadmap TASK-13). */
const ASSIGNEE_SELECT = {
  id: true,
  displayName: true,
  kind: true,
  agentProfile: { select: { modelName: true } },
} as const;

/** The assignee as the API shows it: the agent's model lifted out of its profile. */
function presentAssignee<
  T extends {
    id: string;
    displayName: string;
    kind: 'HUMAN' | 'AI_AGENT';
    agentProfile: { modelName: string | null } | null;
  },
>(assignee: T | null) {
  return assignee
    ? {
        id: assignee.id,
        displayName: assignee.displayName,
        kind: assignee.kind,
        model: assignee.agentProfile?.modelName ?? null,
      }
    : null;
}

export const CARD_INCLUDE = {
  assignee: { select: ASSIGNEE_SELECT },
  reviewer: { select: { id: true, displayName: true, kind: true } },
  subtasks: { where: { deletedAt: null }, select: { status: true } },
  dependencies: { select: { dependsOnTask: { select: { status: true } } } },
} satisfies Prisma.TaskInclude;

export type CardRow = Prisma.TaskGetPayload<{ include: typeof CARD_INCLUDE }>;

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly progressRollup: ProgressRollupService,
    private readonly permissionsResolver: PermissionsResolverService,
    private readonly writeBack: WriteBackService,
    private readonly audit: AuditService,
    private readonly events: EventEmitter2,
    private readonly instantCloses: InstantCloseService,
    private readonly removal: RoadmapRemovalService,
  ) {}

  /**
   * Board cards (brief §15): every task field plus what a card shows at a
   * glance — the assignee and their kind, rolled-up progress, and subtask
   * and dependency counts. A dependency is "open" until the task it points
   * to is TERMINADA; an unresolved external reference counts as open.
   */
  async findAllForProject(projectId: string, filters: TaskListFilters) {
    return this.cardsOf(
      await this.prisma.task.findMany({
        where: { projectId, deletedAt: null, ...filters },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: CARD_INCLUDE,
      }),
    );
  }

  /**
   * The same cards a page at a time (Roadmap IMPROVEMENT-01d3): at most `limit`
   * (default DEFAULT_PAGE_SIZE) in creation order, and the cursor of the next
   * page when there is one. An unbounded list of tasks was 89 KB for 95 of them.
   */
  async findPageForProject(
    projectId: string,
    filters: TaskListFilters,
    page: TaskPage,
  ) {
    const limit = page.limit ?? DEFAULT_PAGE_SIZE;
    const rows = await this.prisma.task.findMany({
      where: {
        projectId,
        deletedAt: null,
        ...filters,
        ...(page.cursor ? afterPosition(decodeCursor(page.cursor)) : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: CARD_INCLUDE,
      take: limit + 1,
    });
    const { page: kept, nextCursor } = pageOf(rows, limit);
    return { tasks: await this.cardsOf(kept), nextCursor };
  }

  async cardsOf(tasks: CardRow[]) {
    // Progress for the whole list from one batch of reads, not a query per task.
    const progress = await this.progressRollup.computeTasksProgress(tasks);
    // Closed within minutes of starting, in the ledger (Roadmap TASK-12): one read for the list.
    const instant =
      tasks.length > 0
        ? await this.instantCloses.flagged(
            tasks[0].projectId,
            tasks.map((task) => task.externalId),
          )
        : new Set<string>();
    return Promise.all(
      tasks.map(async ({ subtasks, dependencies, assignee, ...task }) => ({
        ...task,
        assignee: presentAssignee(assignee),
        computedProgress: progress.get(task.id) ?? 0,
        instantClose: task.externalId !== null && instant.has(task.externalId),
        subtaskCounts: {
          total: subtasks.length,
          done: subtasks.filter(
            (subtask) => subtask.status === TaskStatus.TERMINADA,
          ).length,
        },
        dependencyCounts: {
          total: dependencies.length,
          open: dependencies.filter(
            (dependency) =>
              dependency.dependsOnTask?.status !== TaskStatus.TERMINADA,
          ).length,
        },
      })),
    );
  }

  async findById(projectId: string, taskId: string) {
    const owned = await this.getOwned(projectId, taskId);
    const [full, computedProgress, instant] = await Promise.all([
      this.prisma.task.findUniqueOrThrow({
        where: { id: taskId },
        include: {
          subtasks: { where: { deletedAt: null } },
          dependencies: {
            include: {
              dependsOnTask: {
                select: { id: true, title: true, status: true },
              },
            },
          },
          assignments: {
            orderBy: { assignedAt: 'desc' },
            include: { actor: { select: { id: true, displayName: true } } },
          },
          assignee: { select: ASSIGNEE_SELECT },
          reviewer: { select: { id: true, displayName: true, kind: true } },
          // Brief §17 "actividad de agentes" — ordered by ingestion, never by
          // the agent-authored (untrusted) timestampFromLog.
          agentLogEvents: {
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: {
              id: true,
              agentName: true,
              statusWord: true,
              summary: true,
              timestampFromLog: true,
              createdAt: true,
            },
          },
        },
      }),
      this.progressRollup.computeTaskProgress(taskId),
      this.instantCloses.flagged(projectId, [owned.externalId]),
    ]);
    return {
      ...full,
      assignee: presentAssignee(full.assignee),
      computedProgress,
      instantClose: full.externalId !== null && instant.has(full.externalId),
    };
  }

  /**
   * Creating and editing a task's own fields, and declaring its
   * dependencies, need `task.write` (Roadmap SECURITY-02) — checked here,
   * not on the controller, so the MCP tools that call this service
   * directly are held to the same rule as REST. Moving and assigning keep
   * their own dynamic permissions (`transition`, `assign`).
   */
  private async assertCanWrite(projectId: string, actorId: string) {
    const allowed = await this.permissionsResolver.hasPermission(
      actorId,
      PERMISSIONS.TASK_WRITE,
      projectId,
    );
    if (!allowed) {
      throw new ForbiddenException(
        `Missing permission: ${PERMISSIONS.TASK_WRITE}`,
      );
    }
  }

  /**
   * Task creation is a write-back trigger (docs/synchronization.md) — mints an
   * externalId and appends an Agentslog entry. The DTO already refuses an
   * incomplete task (brief §9); this validates the structure it hangs from.
   */
  async create(
    projectId: string,
    dto: CreateTaskDto,
    requesterActorId: string,
    origin: AuditOrigin = 'UI',
    idempotencyKey?: string,
  ) {
    await this.assertCanWrite(projectId, requesterActorId);
    await this.assertHierarchy(projectId, dto);
    assertDateOrder(dto);
    const fields = toTaskFields(dto);
    return this.writeBack.inTransaction(projectId, async (tx) => {
      // Under the project's lock, so two requests with one key cannot both
      // miss each other's row (Roadmap BUG-07b).
      if (idempotencyKey) {
        const earlier = await this.earlierCreation(
          tx,
          projectId,
          requesterActorId,
          idempotencyKey,
          requestFingerprint(dto),
        );
        if (earlier) {
          return earlier;
        }
      }
      const created = await tx.task.create({
        data: {
          projectId,
          sourceOrigin: 'UI',
          ...fields,
          title: dto.title,
          acceptanceCriteria: dto.acceptanceCriteria,
        },
      });
      await this.audit.record(
        {
          projectId,
          actorId: requesterActorId,
          entityType: 'Task',
          entityId: created.id,
          operation: 'CREATE',
          origin,
          newValue: diffFields({}, fields)?.newValue,
        },
        tx,
      );
      // The document is written in the same transaction: a failure to write it
      // undoes the task too, so there is nothing to duplicate on a retry.
      const result = await this.writeBack.recordTaskEvent(
        projectId,
        created.id,
        'CREATED',
        requesterActorId,
        tx,
        origin,
      );
      if (idempotencyKey) {
        await tx.idempotencyKey.create({
          data: {
            projectId,
            actorId: requesterActorId,
            key: idempotencyKey,
            requestHash: requestFingerprint(dto),
            taskId: created.id,
          },
        });
      }
      return result;
    });
  }

  /**
   * The task a request with this key already created, if the key is still
   * remembered (Roadmap BUG-07b). Expired keys of the project are dropped on
   * the way, so the table needs no separate job. The same key for a different
   * request is a client bug and is refused; a key whose task has since been
   * removed no longer stands for anything, so it is released for a new task.
   */
  private async earlierCreation(
    tx: Prisma.TransactionClient,
    projectId: string,
    actorId: string,
    key: string,
    requestHash: string,
  ) {
    await tx.idempotencyKey.deleteMany({
      where: {
        projectId,
        createdAt: { lt: new Date(Date.now() - IDEMPOTENCY_WINDOW_MS) },
      },
    });
    const remembered = await tx.idempotencyKey.findUnique({
      where: { projectId_actorId_key: { projectId, actorId, key } },
      include: { task: true },
    });
    if (!remembered) {
      return null;
    }
    if (remembered.requestHash !== requestHash) {
      throw new UnprocessableEntityException(
        'This Idempotency-Key was already used for a different request',
      );
    }
    if (remembered.task.deletedAt) {
      await tx.idempotencyKey.delete({ where: { id: remembered.id } });
      return null;
    }
    return remembered.task;
  }

  /**
   * Audits exactly the fields that changed — sync's per-field conflict
   * check reads them (docs/synchronization.md step 5), so a UI edit to a
   * Roadmap-backed field is never silently overwritten. A no-op PATCH
   * writes nothing. A changed title or acceptance criteria is then written
   * into the task's Roadmap row ("Field edits").
   */
  async update(
    projectId: string,
    taskId: string,
    dto: UpdateTaskDto,
    requesterActorId: string,
    origin: AuditOrigin = 'UI',
  ) {
    await this.assertCanWrite(projectId, requesterActorId);
    const task = await this.getOwned(projectId, taskId);
    const patch = dto as TaskPatch;

    // Checked against what the task will hold after the PATCH, so moving one
    // link (or date) can't leave it disagreeing with a stored one.
    if (HIERARCHY_FIELDS.some((field) => patch[field] !== undefined)) {
      await this.assertHierarchy(projectId, {
        phaseId: afterPatch(patch.phaseId, task.phaseId),
        epicId: afterPatch(patch.epicId, task.epicId),
        templateId: afterPatch(patch.templateId, task.templateId),
        parentTaskId: afterPatch(patch.parentTaskId, task.parentTaskId),
      });
    }
    if (patch.parentTaskId) {
      await this.assertNoParentCycle(taskId, patch.parentTaskId);
    }
    if (DATE_FIELDS.some((field) => patch[field] !== undefined)) {
      assertDateOrder({
        startDate: afterPatch(patch.startDate, task.startDate),
        estimatedDate: afterPatch(patch.estimatedDate, task.estimatedDate),
        dueDate: afterPatch(patch.dueDate, task.dueDate),
      });
    }
    if (patch.progressPercent !== undefined && patch.progressPercent !== null) {
      const subtaskCount = await this.prisma.task.count({
        where: { parentTaskId: taskId, deletedAt: null },
      });
      if (subtaskCount > 0) {
        // Brief §17, docs/domain-model.md rollup rule 2: read-only once derived.
        throw new BadRequestException(
          'progressPercent is derived from subtasks once a task has them',
        );
      }
    }

    const fields = toTaskFields(dto);
    const diff = diffFields(task as unknown as Record<string, unknown>, fields);
    if (!diff) {
      return task;
    }
    const onlyProgress = Object.keys(diff.newValue).every(
      (field) => field === 'progressPercent',
    );
    const previous: RoadmapFieldEdit = {};
    if ('title' in diff.newValue) {
      // What the document holds, which is not the normalized title a task may
      // show (Roadmap GAP-39d): the write-back checks the cell against this.
      previous.title = sourceTitleOf(task);
    }
    if ('acceptanceCriteria' in diff.newValue) {
      previous.acceptanceCriteria = diff.previousValue.acceptanceCriteria as
        string | null;
    }
    // Where the task sits is written into a YAML entry as its `parent` (Roadmap
    // GAP-35d).
    if (
      'parentTaskId' in diff.newValue ||
      'epicId' in diff.newValue ||
      'phaseId' in diff.newValue
    ) {
      previous.hierarchy = {
        parentTaskId: task.parentTaskId,
        epicId: task.epicId,
        phaseId: task.phaseId,
      };
    }
    // Written into a YAML entry, which alone has such fields (Roadmap GAP-35c).
    if ('priority' in diff.newValue) {
      previous.priority = diff.previousValue.priority as string | null;
    }
    if ('progressPercent' in diff.newValue) {
      previous.progressPercent = diff.previousValue.progressPercent as
        number | null;
    }
    return this.writeBack.inTransaction(projectId, async (tx) => {
      const result = await tx.task.update({
        where: { id: taskId },
        data: {
          ...fields,
          // A title a person writes stands as written: any normalization of the
          // old one is over (Roadmap GAP-39d). Not part of the audited diff.
          ...('title' in diff.newValue && typeof fields.title === 'string'
            ? personTitleData(fields.title)
            : {}),
        },
      });
      await this.audit.record(
        {
          projectId,
          actorId: requesterActorId,
          entityType: 'Task',
          entityId: taskId,
          operation: onlyProgress ? 'PROGRESS_CHANGE' : 'UPDATE',
          origin,
          ...diff,
        },
        tx,
      );
      if (Object.keys(previous).length > 0 && result.externalId) {
        return this.writeBack.recordFieldEdit(
          projectId,
          taskId,
          previous,
          requesterActorId,
          tx,
          origin,
        );
      }
      return result;
    });
  }

  /**
   * Dynamic permission (task.assign normally, task.reassign.locked while
   * EN_DESARROLLO — brief §7) can't be expressed by a static
   * @RequirePermission decorator, so it's resolved here instead.
   */
  async assign(
    projectId: string,
    taskId: string,
    actorId: string,
    requesterActorId: string,
    origin: AuditOrigin = 'UI',
  ) {
    const task = await this.getOwned(projectId, taskId);

    const wasLocked = isAssigneeLocked(toSharedStatus(task.status));
    const requiredPermission = wasLocked
      ? REASSIGN_LOCKED_PERMISSION
      : PERMISSIONS.TASK_ASSIGN;
    const allowed = await this.permissionsResolver.hasPermission(
      requesterActorId,
      requiredPermission,
      projectId,
    );
    if (!allowed) {
      throw new ForbiddenException(`Missing permission: ${requiredPermission}`);
    }

    const member = await this.prisma.projectMember.findUnique({
      where: { projectId_actorId: { projectId, actorId } },
      include: { actor: { select: { isActive: true } } },
    });
    if (!member || !member.isActive) {
      throw new BadRequestException('Assignee must be a project member');
    }
    if (!member.actor.isActive) {
      throw new BadRequestException('Assignee is inactive');
    }

    // ASIGNADA literally means "has an assignee" — a PENDIENTE task that
    // gets assigned moves there too, using the same task.assign permission
    // already checked above (matches the PENDIENTE->ASIGNADA transition rule).
    const nextStatus =
      task.status === TaskStatus.PENDIENTE ? TaskStatus.ASIGNADA : task.status;

    const previousAssigneeName = task.assigneeActorId
      ? ((
          await this.prisma.actor.findUnique({
            where: { id: task.assigneeActorId },
            select: { displayName: true },
          })
        )?.displayName ?? null)
      : null;

    const written = await this.writeBack.inTransaction(
      projectId,
      async (tx) => {
        // Everything above (the lock check, the permission it chose, the next
        // status) was decided from the task as it was read. The write only
        // lands if the task is still exactly that: otherwise a concurrent
        // transition or assignment already changed it, and writing on would
        // sneak past the EN_DESARROLLO lock or restore a stale status
        // (Roadmap BUG-04). Done first, so a lost race leaves nothing behind.
        const { count } = await tx.task.updateMany({
          where: {
            id: taskId,
            deletedAt: null,
            status: task.status,
            assigneeActorId: task.assigneeActorId,
          },
          data: {
            assigneeActorId: actorId,
            status: nextStatus,
            ...statusStamp(task.status, nextStatus),
          },
        });
        if (count !== 1) {
          throw new ConflictException(STALE_TASK_MESSAGE);
        }
        await tx.taskAssignment.updateMany({
          where: { taskId, unassignedAt: null },
          data: { unassignedAt: new Date() },
        });
        await tx.taskAssignment.create({
          data: { taskId, actorId, assignedByActorId: requesterActorId },
        });
        await this.audit.record(
          {
            projectId,
            actorId: requesterActorId,
            entityType: 'Task',
            entityId: taskId,
            operation: task.assigneeActorId ? 'REASSIGN' : 'ASSIGN',
            // Includes `status` only when the PENDIENTE->ASIGNADA side effect
            // fires — sync's per-field conflict check (docs/synchronization.md
            // step 5) reads this newValue to know which fields the UI touched,
            // and an unchanged status is not one of them.
            previousValue: {
              assigneeActorId: task.assigneeActorId,
              ...(nextStatus !== task.status ? { status: task.status } : {}),
            },
            newValue: {
              assigneeActorId: actorId,
              ...(nextStatus !== task.status ? { status: nextStatus } : {}),
            },
            origin,
          },
          tx,
        );

        // A locked reassignment is a lifecycle write-back trigger (Agentslog entry
        // + row). Any other assignment is an in-place edit of who the entry names
        // (docs/synchronization.md "Field edits", Roadmap GAP-35a): no Agentslog
        // entry, but the document must not keep naming the previous assignee.
        // Either way it is written in this same transaction (Roadmap BUG-07).
        if (wasLocked) {
          return this.writeBack.recordTaskEvent(
            projectId,
            taskId,
            'LOCKED_REASSIGN',
            requesterActorId,
            tx,
            origin,
          );
        }
        if (task.externalId) {
          await this.writeBack.recordFieldEdit(
            projectId,
            taskId,
            {
              assignee: previousAssigneeName,
              ...(nextStatus !== task.status ? { status: task.status } : {}),
            },
            requesterActorId,
            tx,
            origin,
          );
        }
        return null;
      },
    );
    const result = written ?? (await this.getOwned(projectId, taskId));
    // After the commit, so a notification never describes an assignment that
    // rolled back; a listener that fails must not fail the assignment.
    try {
      await this.events.emitAsync('task.assigned', {
        projectId,
        taskId,
        title: task.title,
        externalId: task.externalId,
        assigneeActorId: actorId,
        previousAssigneeActorId: task.assigneeActorId,
        byActorId: requesterActorId,
      });
    } catch (error) {
      this.logger.warn(`task.assigned listeners failed: ${String(error)}`);
    }
    return result;
  }

  /**
   * The members who may be asked to review a task: active, in the project, and holding the permission
   * to approve QA there (Roadmap SUBTASK-09.3). The list a person chooses from; the API accepts any
   * active member until the project decides who may review (DEC-006).
   */
  async reviewerCandidates(projectId: string) {
    const members = await this.prisma.projectMember.findMany({
      where: { projectId, isActive: true, actor: { isActive: true } },
      select: {
        actor: { select: { id: true, displayName: true, kind: true } },
      },
      orderBy: { joinedAt: 'asc' },
    });
    const candidates: (typeof members)[number]['actor'][] = [];
    for (const { actor } of members) {
      if (
        await this.permissionsResolver.hasPermission(
          actor.id,
          PERMISSIONS.TASK_QA_APPROVE,
          projectId,
        )
      ) {
        candidates.push(actor);
      }
    }
    return candidates;
  }

  /**
   * What a project that requires approval asks of a move to QA (Roadmap SUBTASK-09.2, DEC-006): a
   * reviewer, who can approve QA in the project, and who is not the person who developed the task.
   * Enforced here and not in the UI, so the board, the task page and the MCP tools are held to it alike.
   * A project that does not require it is asked nothing, as before.
   */
  private async assertReviewerRules(
    projectId: string,
    assigneeActorId: string | null,
    reviewerActorId: string | null,
  ): Promise<void> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { qaApprovalRequired: true },
    });
    if (!project?.qaApprovalRequired) {
      return;
    }
    if (!reviewerActorId) {
      throw new BadRequestException(
        'This project requires a reviewer to move a task to QA',
      );
    }
    if (reviewerActorId === assigneeActorId) {
      throw new BadRequestException(
        'The reviewer must not be the person who developed the task',
      );
    }
    const canApprove = await this.permissionsResolver.hasPermission(
      reviewerActorId,
      PERMISSIONS.TASK_QA_APPROVE,
      projectId,
    );
    if (!canApprove) {
      throw new BadRequestException(
        'The reviewer must be able to approve QA in this project',
      );
    }
  }

  /** Whether the project writes a move to QA into its ledger (Roadmap TASK-08): off for every project until it opts in. */
  private async recordsQaHandoff(
    tx: Prisma.TransactionClient,
    projectId: string,
  ): Promise<boolean> {
    const project = await tx.project.findUnique({
      where: { id: projectId },
      select: { ledgerQaHandoff: true },
    });
    return project?.ledgerQaHandoff ?? false;
  }

  /** An actor named for a role on a task must be an active member of the project, and active itself. */
  private async assertActiveMember(
    projectId: string,
    actorId: string,
    who: string,
  ): Promise<void> {
    const member = await this.prisma.projectMember.findUnique({
      where: { projectId_actorId: { projectId, actorId } },
      include: { actor: { select: { isActive: true } } },
    });
    if (!member || !member.isActive) {
      throw new BadRequestException(`${who} must be a project member`);
    }
    if (!member.actor.isActive) {
      throw new BadRequestException(`${who} is inactive`);
    }
  }

  /** Kanban transition (docs/domain-model.md, task-status-policy.ts) — the one legal way to change Task.status. */
  async transition(
    projectId: string,
    taskId: string,
    toStatus: TaskStatus,
    requesterActorId: string,
    origin: AuditOrigin = 'UI',
    reviewerActorId?: string | null,
    note?: string,
  ) {
    const task = await this.getOwned(projectId, taskId);
    // A reviewer goes with the move to QA and nowhere else (Roadmap SUBTASK-09.1).
    if (reviewerActorId && toStatus !== TaskStatus.QA) {
      throw new BadRequestException(
        'A reviewer can only be asked for with the move to QA',
      );
    }
    // A note goes with the handoff to QA or with the answer to it, a return or an approval: the moves a
    // reviewer reads (Roadmap TASK-08, TASK-10).
    const answersQa =
      task.status === TaskStatus.QA &&
      (toStatus === TaskStatus.EN_DESARROLLO ||
        toStatus === TaskStatus.TERMINADA);
    if (note && toStatus !== TaskStatus.QA && !answersQa) {
      throw new BadRequestException(
        'A note can only go with the move to QA or the answer to it',
      );
    }

    const rule = findTransitionRule(toSharedStatus(task.status), toStatus);
    if (!rule) {
      throw new BadRequestException(
        `Cannot transition from ${task.status} to ${toStatus}`,
      );
    }
    const allowed = await this.permissionsResolver.hasPermission(
      requesterActorId,
      rule.requiredPermission,
      projectId,
    );
    if (!allowed) {
      throw new ForbiddenException(
        `Missing permission: ${rule.requiredPermission}`,
      );
    }

    // An active member of this project, asked at the time of the move: they are the one to look at it.
    if (reviewerActorId) {
      await this.assertActiveMember(projectId, reviewerActorId, 'The reviewer');
    }
    if (toStatus === TaskStatus.QA) {
      await this.assertReviewerRules(
        projectId,
        task.assigneeActorId,
        reviewerActorId ?? null,
      );
    }

    const written = await this.writeBack.inTransaction(
      projectId,
      async (tx) => {
        // Only if the task is still in the status the rule and permission
        // above were checked against (Roadmap BUG-04): two concurrent moves,
        // or a move racing an assignment, must not both apply on stale state.
        const { count } = await tx.task.updateMany({
          where: { id: taskId, deletedAt: null, status: task.status },
          data: {
            status: toStatus,
            assigneeLockedAt: isAssigneeLocked(toStatus) ? new Date() : null,
            completedAt: completedAtFor(task.status, toStatus),
            ...statusStamp(task.status, toStatus),
            ...(toStatus === TaskStatus.QA && reviewerActorId
              ? { reviewerActorId, reviewRequestedAt: new Date() }
              : {}),
          },
        });
        if (count !== 1) {
          throw new ConflictException(STALE_TASK_MESSAGE);
        }
        await this.audit.record(
          {
            projectId,
            actorId: requesterActorId,
            entityType: 'Task',
            entityId: taskId,
            operation: 'STATUS_CHANGE',
            previousValue: {
              status: task.status,
              ...(task.reviewerActorId
                ? { reviewerActorId: task.reviewerActorId }
                : {}),
            },
            newValue: {
              status: toStatus,
              ...(toStatus === TaskStatus.QA && reviewerActorId
                ? { reviewerActorId }
                : {}),
              ...(note ? { note } : {}),
            },
            origin,
          },
          tx,
        );

        // The document is written in the same transaction (docs/synchronization.md step 3): the moves
        // below with their ledger entry; a move into the backlog into the row's Status cell alone
        // (Roadmap BUG-29); a move to QA only in a project that asked for its ledger handoff.
        if (toStatus === TaskStatus.QA) {
          // The handoff reaches the ledger only in a project that asked for it (Roadmap TASK-08, GAP-40).
          return (await this.recordsQaHandoff(tx, projectId))
            ? this.writeBack.recordTaskEvent(
                projectId,
                taskId,
                'STATUS_QA',
                requesterActorId,
                tx,
                origin,
                note,
              )
            : null;
        }
        if (toStatus === TaskStatus.EN_DESARROLLO) {
          return this.writeBack.recordTaskEvent(
            projectId,
            taskId,
            'STATUS_EN_DESARROLLO',
            requesterActorId,
            tx,
            origin,
            note,
          );
        }
        if (toStatus === TaskStatus.TERMINADA) {
          return this.writeBack.recordTaskEvent(
            projectId,
            taskId,
            'STATUS_TERMINADA',
            requesterActorId,
            tx,
            origin,
            note,
          );
        }
        if (task.externalId) {
          return this.writeBack.recordFieldEdit(
            projectId,
            taskId,
            { status: task.status },
            requesterActorId,
            tx,
            origin,
          );
        }
        return null;
      },
    );
    return written ?? this.getOwned(projectId, taskId);
  }

  async addDependency(
    projectId: string,
    taskId: string,
    dto: AddDependencyDto,
    requesterActorId: string,
    origin: AuditOrigin = 'UI',
  ) {
    await this.assertCanWrite(projectId, requesterActorId);
    await this.getOwned(projectId, taskId);

    if (dto.dependsOnTaskId) {
      if (dto.dependsOnTaskId === taskId) {
        throw new BadRequestException('A task cannot depend on itself');
      }
      await this.getOwned(projectId, dto.dependsOnTaskId);
      await this.assertNoDependencyCycle(
        projectId,
        taskId,
        dto.dependsOnTaskId,
      );
    }

    return this.writeBack.inTransaction(projectId, async (tx) => {
      // Checked under the project's lock, so two requests for the same one
      // cannot both find it missing (Roadmap IMPROVEMENT-01d2).
      const same = [
        ...(dto.dependsOnTaskId
          ? [{ dependsOnTaskId: dto.dependsOnTaskId }]
          : []),
        ...(dto.rawExternalRef ? [{ rawExternalRef: dto.rawExternalRef }] : []),
      ];
      if (
        same.length > 0 &&
        (await tx.taskDependency.findFirst({
          where: { taskId, OR: same },
          select: { id: true },
        }))
      ) {
        throw new ConflictException('The task already depends on that');
      }
      await tx.taskDependency.create({
        data: {
          taskId,
          dependsOnTaskId: dto.dependsOnTaskId,
          rawExternalRef: dto.rawExternalRef,
        },
      });
      await this.audit.record(
        {
          projectId,
          actorId: requesterActorId,
          entityType: 'Task',
          entityId: taskId,
          operation: 'DEPENDENCY_ADD',
          origin,
          newValue: diffFields(
            {},
            {
              dependsOnTaskId: dto.dependsOnTaskId,
              rawExternalRef: dto.rawExternalRef,
            },
          )?.newValue,
        },
        tx,
      );
      return this.writeBack.recordDependencyAdded(
        projectId,
        taskId,
        requesterActorId,
        tx,
        origin,
      );
    });
  }

  /**
   * Takes one dependency off a task (Roadmap IMPROVEMENT-01d2), and out of the
   * "Depends on" cell of its Roadmap row in the same transaction. A dependency
   * belongs to the task it is on, so an id from another task is not found.
   */
  async removeDependency(
    projectId: string,
    taskId: string,
    dependencyId: string,
    requesterActorId: string,
    origin: AuditOrigin = 'UI',
  ) {
    await this.assertCanWrite(projectId, requesterActorId);
    await this.getOwned(projectId, taskId);

    return this.writeBack.inTransaction(projectId, async (tx) => {
      const dependency = await tx.taskDependency.findFirst({
        where: { id: dependencyId, taskId },
      });
      if (!dependency) {
        throw new NotFoundException('Dependency not found');
      }
      await tx.taskDependency.delete({ where: { id: dependency.id } });
      await this.audit.record(
        {
          projectId,
          actorId: requesterActorId,
          entityType: 'Task',
          entityId: taskId,
          operation: 'DEPENDENCY_REMOVE',
          origin,
          previousValue: {
            dependsOnTaskId: dependency.dependsOnTaskId,
            rawExternalRef: dependency.rawExternalRef,
          },
        },
        tx,
      );
      return this.writeBack.recordDependencyRemoved(
        projectId,
        taskId,
        requesterActorId,
        tx,
        origin,
      );
    });
  }

  /**
   * Brief §25 "eliminación", §31 CRUD. A soft delete (docs/domain-model.md):
   * the task leaves every view but keeps its audit trail and externalId, and
   * its Roadmap row is taken out after a REMOVED Agentslog entry
   * (docs/synchronization.md "Removal"). A task with live subtasks is refused,
   * so no subtask is left under a parent nobody can see.
   */
  async remove(
    projectId: string,
    taskId: string,
    requesterActorId: string,
    origin: AuditOrigin = 'UI',
  ) {
    const task = await this.getOwned(projectId, taskId);
    const subtaskCount = await this.prisma.task.count({
      where: { parentTaskId: taskId, deletedAt: null },
    });
    if (subtaskCount > 0) {
      throw new BadRequestException('Remove or move its subtasks first');
    }

    return this.writeBack.inTransaction(projectId, async (tx) => {
      const deletedAt = new Date();
      // Dependency links are structure, not history: they go with the task.
      await tx.taskDependency.deleteMany({
        where: { OR: [{ taskId }, { dependsOnTaskId: taskId }] },
      });
      await tx.taskAssignment.updateMany({
        where: { taskId, unassignedAt: null },
        data: { unassignedAt: deletedAt },
      });
      const result = await tx.task.update({
        where: { id: taskId },
        data: { deletedAt, removalCause: 'APP' },
      });
      await this.audit.record(
        {
          projectId,
          actorId: requesterActorId,
          entityType: 'Task',
          entityId: taskId,
          operation: 'DELETE',
          origin,
          previousValue: {
            externalId: task.externalId,
            title: task.title,
            status: task.status,
            roadmapTable: task.roadmapTable,
          },
          newValue: { deletedAt: deletedAt.toISOString() },
        },
        tx,
      );
      if (!result.externalId) {
        return result;
      }
      return this.writeBack.recordTaskRemoval(
        projectId,
        taskId,
        requesterActorId,
        tx,
        origin,
      );
    });
  }

  /**
   * Writes the row of a task the document removed back into it, with the task's own data, and puts the
   * task back into every view (Roadmap GAP-77, which moved here the restore of GAP-46). It keeps its
   * status, assignee and history, and the ledger gets no entry. Writing the document takes
   * `task.write`, as creating a task does; a task a person removed is not brought back this way (BR-010).
   */
  async restoreRow(
    projectId: string,
    taskId: string,
    requesterActorId: string,
    origin: AuditOrigin = 'UI',
  ) {
    await this.assertCanWrite(projectId, requesterActorId);
    return this.writeBack.inTransaction(projectId, async (tx) => {
      // Read under the project's lock: a sync may have brought it back meanwhile.
      const task = await tx.task.findFirst({
        where: { id: taskId, projectId, deletedAt: { not: null } },
      });
      if (!task) {
        throw new NotFoundException('Task not found');
      }
      if (task.removalCause !== 'ROADMAP') {
        throw new BadRequestException(
          'Only a task removed because its row left the Roadmap can have it restored',
        );
      }
      await this.removal.restore(tx, task, {
        origin,
        actorId: requesterActorId,
      });
      return this.writeBack.recordTaskEvent(
        projectId,
        taskId,
        'RESTORED',
        requesterActorId,
        tx,
        origin,
      );
    });
  }

  /** A task that belongs to this project and has not been removed. */
  private async getOwned(projectId: string, taskId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, projectId, deletedAt: null },
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    return task;
  }

  /**
   * Brief §9 "validar la estructura": every link belongs to this project, and
   * the links agree with each other — an epic that sits in a phase can only
   * be combined with that phase, a template with its own epic.
   */
  private async assertHierarchy(projectId: string, refs: HierarchyRefs) {
    const [phase, epic, template, parentTask] = await Promise.all([
      refs.phaseId
        ? this.prisma.phase.findFirst({
            where: { id: refs.phaseId, projectId, deletedAt: null },
          })
        : null,
      refs.epicId
        ? this.prisma.epic.findFirst({
            where: { id: refs.epicId, projectId, deletedAt: null },
          })
        : null,
      refs.templateId
        ? this.prisma.template.findFirst({
            where: { id: refs.templateId, projectId },
          })
        : null,
      refs.parentTaskId
        ? this.prisma.task.findFirst({
            where: { id: refs.parentTaskId, projectId, deletedAt: null },
            select: { id: true },
          })
        : null,
    ]);
    if (refs.phaseId && !phase) {
      throw new BadRequestException('phaseId does not belong to this project');
    }
    if (refs.epicId && !epic) {
      throw new BadRequestException('epicId does not belong to this project');
    }
    if (refs.templateId && !template) {
      throw new BadRequestException(
        'templateId does not belong to this project',
      );
    }
    if (refs.parentTaskId && !parentTask) {
      throw new BadRequestException(
        'parentTaskId does not belong to this project',
      );
    }
    if (epic?.phaseId && refs.phaseId && epic.phaseId !== refs.phaseId) {
      throw new BadRequestException('epicId belongs to a different phase');
    }
    if (template?.epicId && refs.epicId && template.epicId !== refs.epicId) {
      throw new BadRequestException('templateId belongs to a different epic');
    }
  }

  /** A re-parented subtask can't become an ancestor of its own new parent — would deadlock progress rollup's recursion. */
  private async assertNoParentCycle(taskId: string, newParentId: string) {
    if (taskId === newParentId) {
      throw new BadRequestException('A task cannot be its own parent');
    }
    let current: string | null = newParentId;
    const seen = new Set<string>();
    while (current) {
      if (current === taskId) {
        throw new BadRequestException('parentTaskId would create a cycle');
      }
      if (seen.has(current)) {
        break;
      }
      seen.add(current);
      const parent: { parentTaskId: string | null } | null =
        await this.prisma.task.findUnique({
          where: { id: current },
          select: { parentTaskId: true },
        });
      current = parent?.parentTaskId ?? null;
    }
  }

  /** Adding taskId -> dependsOnTaskId is a cycle iff dependsOnTaskId can already reach taskId — checked against the project's edges read once, not a query per hop (Roadmap IMPROVEMENT-01a). */
  private async assertNoDependencyCycle(
    projectId: string,
    taskId: string,
    dependsOnTaskId: string,
  ) {
    const graph = buildDependencyGraph(
      await this.prisma.taskDependency.findMany({
        where: { task: { projectId } },
        select: { taskId: true, dependsOnTaskId: true },
      }),
    );
    if (wouldCloseCycle(graph, taskId, dependsOnTaskId)) {
      throw new BadRequestException('This dependency would create a cycle');
    }
  }
}

/** The persisted shape of a create/update payload; `undefined` means "not provided", `null` clears. */
function toTaskFields(dto: UpdateTaskDto) {
  const patch = dto as TaskPatch;
  return {
    title: dto.title,
    description: patch.description,
    phaseId: patch.phaseId,
    epicId: patch.epicId,
    templateId: patch.templateId,
    parentTaskId: patch.parentTaskId,
    priority: patch.priority,
    acceptanceCriteria: dto.acceptanceCriteria,
    startDate: toDate(patch.startDate),
    estimatedDate: toDate(patch.estimatedDate),
    dueDate: toDate(patch.dueDate),
    progressPercent: patch.progressPercent,
  };
}

function toDate(value: string | null | undefined): Date | null | undefined {
  return value === undefined || value === null ? value : new Date(value);
}

/** The value a field holds once a PATCH is applied. */
function afterPatch<P, S>(
  patched: P | null | undefined,
  stored: S | null,
): P | S | null {
  return patched === undefined ? stored : patched;
}

/** Brief §6 dates: a task can be neither estimated nor due before it starts. */
function assertDateOrder(dates: {
  startDate?: Date | string | null;
  estimatedDate?: Date | string | null;
  dueDate?: Date | string | null;
}) {
  const start = toTime(dates.startDate);
  if (start === null) {
    return;
  }
  const estimated = toTime(dates.estimatedDate);
  if (estimated !== null && estimated < start) {
    throw new BadRequestException('estimatedDate cannot be before startDate');
  }
  const due = toTime(dates.dueDate);
  if (due !== null && due < start) {
    throw new BadRequestException('dueDate cannot be before startDate');
  }
}

function toTime(value: Date | string | null | undefined): number | null {
  return value ? new Date(value).getTime() : null;
}

/** Prisma's generated TaskStatus and shared-types' hand-authored one are structurally identical string unions but nominally distinct types. */
function toSharedStatus(status: string): TaskStatus {
  return status as TaskStatus;
}
