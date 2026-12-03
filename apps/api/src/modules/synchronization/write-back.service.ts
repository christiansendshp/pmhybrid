import { createHash } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { DocumentKind, Prisma, TaskStatus } from '@prisma/client';
import type { AuditOrigin, Task, TaskDependency } from '@prisma/client';
import {
  MEMBER_TASKS_RELEASED_EVENT,
  TASKS_WRITTEN_EVENT,
  type MemberTasksReleasedEvent,
} from '../../common/events.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AgentslogParserService } from '../roadmap/agentslog-parser.service.js';
import { RoadmapParserService } from '../roadmap/roadmap-parser.service.js';
import { looksLikeNewFormatRoadmap } from '../roadmap/roadmap-yaml-entry.util.js';
import { rowAgreement } from './row-agreement.util.js';
import { rowContentHash } from './row-content-hash.util.js';
import {
  LEDGER_NAME_INCLUDE,
  ledgerNameOf,
} from '../agents/agent-identity.util.js';
import { appendAgentslogEntry } from '../roadmap/agentslog-writer.util.js';
import {
  acceptsReviewEntries,
  skillLedgerEntries,
  usesSkillLedger,
} from '../roadmap/skill-ledger.util.js';
import { rowStatusDiffers } from '../roadmap/status-vocabulary.util.js';
import {
  normalizeOwnerName,
  type RoadmapOwner,
} from '../roadmap/roadmap-owner.util.js';
import {
  removeRoadmapOwner,
  removeRoadmapRow,
  replaceRoadmapOwner,
  replaceRoadmapRowCells,
  sanitizeField,
  upsertLifecycleRoadmapRow,
} from '../roadmap/roadmap-row-writer.util.js';
import { describeNotSaved } from './sync-failure.util.js';
import { sourceTitleOf } from '../title-normalization/title-state.util.js';
import { PROJECT_REPOSITORY_PROVIDER } from '../git-providers/project-repository-provider.interface.js';
import type { ProjectRepositoryProvider } from '../git-providers/project-repository-provider.interface.js';

/** Task fields a conflict can carry and a resolution can put into the document (Roadmap BUG-06b). */
export interface ResolvedTaskFields {
  title?: string;
  acceptanceCriteria?: string | null;
  status?: TaskStatus;
  assigneeActorId?: string;
  priority?: string | null;
  progressPercent?: number | null;
}

export type WriteBackTrigger =
  | 'CREATED'
  | 'STATUS_EN_DESARROLLO'
  // A move to QA, written into the ledger only by a project that opted in (Roadmap TASK-08).
  | 'STATUS_QA'
  | 'STATUS_TERMINADA'
  | 'LOCKED_REASSIGN'
  // The row of a task whose row left the Roadmap, written back (Roadmap GAP-46): the task's history is
  // in the ledger already, so it adds no entry.
  | 'RESTORED';

/** Pre-edit values of the Roadmap-backed fields a UI edit just changed; absent keys were not changed. */
export interface RoadmapFieldEdit {
  title?: string;
  acceptanceCriteria?: string | null;
  /** Display name of the assignee before the edit, or null if there was none (Roadmap GAP-35a). */
  assignee?: string | null;
  /** The names of a removed member who held the task: they are taken out of its owner (Roadmap GAP-63). */
  releasedBy?: string[];
  /** The status before a move that adds no ledger entry: an assignment, a move into the backlog, a member's removal (Roadmap BUG-29). */
  status?: TaskStatus;
  /** Written only into a YAML entry, the one format with such a field (Roadmap GAP-35c). */
  priority?: string | null;
  progressPercent?: number | null;
  /** Where the task sat before the edit, when the edit moved it: written into a YAML entry as its `parent` (Roadmap GAP-35d). */
  hierarchy?: {
    parentTaskId: string | null;
    epicId: string | null;
    phaseId: string | null;
  };
}

const DOCUMENT_FILENAMES: Record<'ROADMAP' | 'AGENTSLOG', string> = {
  ROADMAP: 'Roadmap.md',
  AGENTSLOG: 'Agentslog.md',
};

/**
 * Postgres -> Documents write-back (docs/synchronization.md). A curated
 * subset of task lifecycle events rewrites the row and appends an Agentslog
 * entry; edits to the Roadmap-backed fields (title, acceptance criteria)
 * rewrite just those cells with no ledger entry (`recordFieldEdit`); every
 * other edit (priority, dates, hierarchy) stays UI-only, to avoid
 * ledger-rotation churn from fine-grained activity. Runs under the same
 * pg_advisory_xact_lock as SynchronizationService.runSync, in its own
 * transaction, so the two naturally serialize against each other.
 *
 * FASE-08 scope trim: on document drift (step 6), this does a *targeted*
 * collision check against the specific task's row rather than running the
 * full read-path reconciliation inline — avoids nesting a second
 * transaction/advisory-lock cycle inside this one. A real drift still
 * raises WRITE_BACK_COLLISION and skips the blind write; it just doesn't
 * also reconcile every other row on the page while doing so. The next
 * scheduled/manual sync catches the rest.
 *
 * Every public method takes the origin of the call that caused the write
 * (`UI` unless the caller says otherwise), and the audit events and the
 * document revision it records carry it, so the trail of a document says that
 * an agent wrote it when an API key did (Roadmap GAP-44). The actor is the
 * requester, which for an API key is the agent.
 */
@Injectable()
export class WriteBackService {
  private readonly logger = new Logger(WriteBackService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PROJECT_REPOSITORY_PROVIDER)
    private readonly repositoryProvider: ProjectRepositoryProvider,
    private readonly roadmapParser: RoadmapParserService,
    private readonly agentslogParser: AgentslogParserService,
    private readonly audit: AuditService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * Runs a change to a task and the write of its document as ONE transaction
   * under the project's advisory lock (Roadmap BUG-07): either the database
   * change and the document write both happen or neither does. A document
   * that cannot be written now fails the request cleanly — nothing saved,
   * nothing to duplicate on a retry — instead of leaving a saved change
   * behind a 500. The lock is taken before the change touches any row, so
   * this cannot deadlock against sync or another write-back, which take it
   * first as well.
   */
  async inTransaction<T>(
    projectId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    let result: T;
    try {
      result = await this.prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${projectId}))`;
          return work(tx);
        },
        { timeout: 20000, maxWait: 10000 },
      );
    } catch (error) {
      const notSaved = describeNotSaved(error);
      if (notSaved) {
        throw new UnprocessableEntityException(notSaved);
      }
      throw error;
    }
    await this.announceWrite(projectId);
    return result;
  }

  /**
   * Says the tasks of the project were written, once the change has committed, so what is derived from them (a
   * phase that is now complete, Roadmap TASK-41) can be checked. A listener's failure never changes the answer of
   * the write.
   */
  private async announceWrite(projectId: string): Promise<void> {
    try {
      await this.events.emitAsync(TASKS_WRITTEN_EVENT, { projectId });
    } catch (error) {
      this.logger.error(
        `A listener of ${TASKS_WRITTEN_EVENT} failed for project ${projectId}: ${String(error)}`,
      );
    }
  }

  /** The caller's transaction when it has one (its change and this write are one unit), else this write's own. */
  private within<T>(
    projectId: string,
    tx: Prisma.TransactionClient | undefined,
    work: (client: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return tx ? work(tx) : this.inTransaction(projectId, work);
  }

  async recordTaskEvent(
    projectId: string,
    taskId: string,
    trigger: WriteBackTrigger,
    requesterActorId: string,
    tx?: Prisma.TransactionClient,
    origin: AuditOrigin = 'UI',
    /** What the person said with a move to QA or back from it, for the ledger entry (Roadmap TASK-08). */
    note?: string,
  ) {
    return this.within(projectId, tx, (client) =>
      this.writeBackLocked(
        client,
        projectId,
        taskId,
        trigger,
        requesterActorId,
        origin,
        note,
      ),
    );
  }

  /**
   * A UI edit to a Roadmap-backed field (title -> Outcome, acceptanceCriteria
   * -> Acceptance check) rewrites just those cells of the task's existing
   * row, wherever it sits. No Agentslog entry: an in-place edit never makes a
   * row vanish, so the ledger-first ordering has nothing to protect
   * (docs/synchronization.md "Field edits").
   */
  async recordFieldEdit(
    projectId: string,
    taskId: string,
    previous: RoadmapFieldEdit,
    requesterActorId: string,
    tx?: Prisma.TransactionClient,
    origin: AuditOrigin = 'UI',
  ) {
    return this.within(projectId, tx, (client) =>
      this.fieldEditLocked(
        client,
        projectId,
        taskId,
        previous,
        requesterActorId,
        origin,
      ),
    );
  }

  /**
   * A conflict resolution that chose PM Hub's value (KEEP_LOCAL, or a
   * MANUAL_EDIT) writes it to the document, so the side that lost is not left
   * holding the old value with a stored hash that says everything is in sync
   * (Roadmap BUG-06b). KEEP_EXTERNAL needs no write.
   *
   * Field by field, and only over what the conflict showed: a field is
   * written only if the document still holds the value the conflict recorded
   * as its side. If it moved on since, that is a newer document edit the
   * person has not seen — it is left, `WRITE_BACK_DEFERRED`, and the next
   * sync raises it as a conflict of its own.
   */
  async recordConflictResolution(
    projectId: string,
    taskId: string,
    chosen: ResolvedTaskFields,
    documentSide: ResolvedTaskFields,
    requesterActorId: string,
    tx?: Prisma.TransactionClient,
    origin: AuditOrigin = 'UI',
  ) {
    return this.within(projectId, tx, (client) =>
      this.resolutionLocked(
        client,
        projectId,
        taskId,
        chosen,
        documentSide,
        requesterActorId,
        origin,
      ),
    );
  }

  /**
   * A conflict settled for the document's side leaves PM Hub holding what the row says, so nothing that
   * was done here before is waiting to be defended any more: the window of unsynced local edits is
   * closed, or the document's next move on that field would be contested again (Roadmap BUG-29). Only
   * when that is so: the row is still the one sync last read, it agrees with the task on its status and
   * on every other field it carries (a move to QA, say, is not written to it), and no other conflict of
   * the task is open.
   */
  async recordDocumentSideTaken(projectId: string, taskId: string) {
    return this.within(projectId, undefined, (tx) =>
      this.documentSideTakenLocked(tx, projectId, taskId),
    );
  }

  private async documentSideTakenLocked(
    tx: Prisma.TransactionClient,
    projectId: string,
    taskId: string,
  ): Promise<void> {
    const task = await tx.task.findUniqueOrThrow({ where: { id: taskId } });
    if (!task.externalId) {
      return;
    }
    const open = await tx.conflict.count({
      where: { entityType: 'Task', entityId: taskId, resolvedAt: null },
    });
    if (open > 0) {
      return;
    }
    const project = await tx.project.findUniqueOrThrow({
      where: { id: projectId },
    });
    const row = this.roadmapParser
      .parseTolerant(
        await this.repositoryProvider.readFile(
          project.docsPath,
          DOCUMENT_FILENAMES.ROADMAP,
        ),
      )
      .rows.find((candidate) => candidate.externalId === task.externalId);
    if (!row || task.lastSyncedContentHash !== rowContentHash(row)) {
      return;
    }
    const agrees = rowAgreement(row, task);
    if (!agrees.status || Object.values(agrees).includes(false)) {
      return;
    }
    await tx.task.update({
      where: { id: taskId },
      data: { lastSyncedAt: new Date() },
    });
  }

  private async resolutionLocked(
    tx: Prisma.TransactionClient,
    projectId: string,
    taskId: string,
    chosen: ResolvedTaskFields,
    documentSide: ResolvedTaskFields,
    requesterActorId: string,
    origin: AuditOrigin,
  ): Promise<void> {
    const project = await tx.project.findUniqueOrThrow({
      where: { id: projectId },
    });
    const task = await tx.task.findUniqueOrThrow({ where: { id: taskId } });
    if (!task.externalId) {
      return;
    }
    const externalId = task.externalId;
    const roadmapContent = await this.repositoryProvider.readFile(
      project.docsPath,
      DOCUMENT_FILENAMES.ROADMAP,
    );
    const currentRow = this.roadmapParser
      .parseTolerant(roadmapContent)
      .rows.find((row) => row.externalId === externalId);
    if (!currentRow) {
      return; // no row to write into: the document dropped it, which sync owns
    }

    const cells: Record<string, string> = {};
    const deferred: string[] = [];
    if ('title' in chosen) {
      if ((currentRow.outcome ?? '') === (documentSide.title ?? '')) {
        cells.Outcome = chosen.title ?? '';
      } else {
        deferred.push('title');
      }
    }
    if ('acceptanceCriteria' in chosen) {
      if (
        (currentRow.acceptanceCheck ?? '') ===
        (documentSide.acceptanceCriteria ?? '')
      ) {
        cells['Acceptance check'] = chosen.acceptanceCriteria ?? '';
      } else {
        deferred.push('acceptanceCriteria');
      }
    }
    if ('status' in chosen) {
      if (currentRow.statusMapped === documentSide.status) {
        cells.Status = chosen.status ?? '';
      } else {
        deferred.push('status');
      }
    }

    if ('priority' in chosen) {
      if ((currentRow.priority ?? null) === (documentSide.priority ?? null)) {
        cells.Priority = chosen.priority ?? '';
      } else {
        deferred.push('priority');
      }
    }
    if ('progressPercent' in chosen) {
      if (
        (currentRow.progress ?? null) === (documentSide.progressPercent ?? null)
      ) {
        cells.Progress = String(chosen.progressPercent ?? '');
      } else {
        deferred.push('progressPercent');
      }
    }

    let owner: RoadmapOwner | null = null;
    if ('assigneeActorId' in chosen) {
      const ids = [chosen.assigneeActorId, documentSide.assigneeActorId].filter(
        (id): id is string => !!id,
      );
      const actors = await tx.actor.findMany({ where: { id: { in: ids } } });
      const winner = actors.find(
        (actor) => actor.id === chosen.assigneeActorId,
      );
      const loser = actors.find(
        (actor) => actor.id === documentSide.assigneeActorId,
      );
      if (
        winner &&
        normalizeOwnerName(currentRow.ownerName ?? '') ===
          normalizeOwnerName(loser?.displayName ?? '')
      ) {
        owner = { name: winner.displayName, kind: winner.kind };
      } else {
        deferred.push('assigneeActorId');
      }
    }

    let updatedMarkdown = roadmapContent;
    const writtenFields: string[] = [];
    if (Object.keys(cells).length > 0) {
      const replaced = replaceRoadmapRowCells(
        roadmapContent,
        externalId,
        cells,
      );
      if (replaced && replaced.replaced.length > 0) {
        updatedMarkdown = replaced.markdown;
        const byHeader: Record<string, string> = {
          Outcome: 'title',
          'Acceptance check': 'acceptanceCriteria',
          Status: 'status',
          Priority: 'priority',
          Progress: 'progressPercent',
        };
        writtenFields.push(
          ...replaced.replaced.map((header) => byHeader[header] ?? header),
        );
      }
    }
    if (owner) {
      const withOwner = replaceRoadmapOwner(
        updatedMarkdown,
        externalId,
        owner,
        new Date().toISOString(),
      );
      if (withOwner !== null) {
        updatedMarkdown = withOwner;
        writtenFields.push('assigneeActorId');
      }
    }

    if (writtenFields.length === 0) {
      if (deferred.length > 0) {
        await this.audit.record(
          {
            projectId,
            actorId: requesterActorId,
            entityType: 'Task',
            entityId: task.id,
            operation: 'WRITE_BACK_DEFERRED',
            origin,
            newValue: { trigger: 'CONFLICT_RESOLUTION', deferred },
          },
          tx,
        );
      }
      return;
    }

    await this.repositoryProvider.writeFile(
      project.docsPath,
      DOCUMENT_FILENAMES.ROADMAP,
      updatedMarkdown,
    );
    await this.recordDocumentRevision(
      tx,
      projectId,
      'ROADMAP',
      DOCUMENT_FILENAMES.ROADMAP,
      updatedMarkdown,
      origin,
    );

    // The written row is the new baseline only if nothing else in it changed
    // on the document side since the conflict was raised.
    const writtenRow = this.roadmapParser
      .parseTolerant(updatedMarkdown)
      .rows.find((row) => row.externalId === externalId);
    if (
      writtenRow &&
      deferred.length === 0 &&
      task.lastSyncedContentHash === rowContentHash(currentRow)
    ) {
      await tx.task.update({
        where: { id: task.id },
        data: {
          lastSyncedContentHash: rowContentHash(writtenRow),
          lastSyncedAt: new Date(),
          rawOwner: writtenRow.rawOwner ?? null,
        },
      });
    }

    await this.audit.record(
      {
        projectId,
        actorId: requesterActorId,
        entityType: 'Task',
        entityId: task.id,
        operation: 'WRITE_BACK',
        origin,
        newValue: {
          trigger: 'CONFLICT_RESOLUTION',
          fields: writtenFields,
          ...(deferred.length > 0 ? { deferred } : {}),
        },
      },
      tx,
    );
  }

  /**
   * Removal (docs/synchronization.md "Removal"): the REMOVED Agentslog entry
   * goes first, then the row is taken out of whichever table holds it — the
   * same ledger-first order as the lifecycle triggers, so a row never
   * vanishes without an entry saying why.
   */
  async recordTaskRemoval(
    projectId: string,
    taskId: string,
    requesterActorId: string,
    tx?: Prisma.TransactionClient,
    origin: AuditOrigin = 'UI',
  ) {
    return this.within(projectId, tx, (client) =>
      this.removalLocked(client, projectId, taskId, requesterActorId, origin),
    );
  }

  /**
   * Dependency write-back (Roadmap GAP-22, docs/synchronization.md
   * "Dependencies"): renders the task's full current dependency set into its
   * Roadmap row's "Depends on" cell — the read direction (document ->
   * TaskDependency, additive-only) already existed; this is the missing
   * write direction. No Agentslog entry: like a field edit, adding a
   * dependency never makes a row vanish, so the ledger-first ordering has
   * nothing to protect. A task with no externalId yet (never write-back'd)
   * or whose row has disappeared from the document is left alone — its
   * dependencies will render on its next real write-back or the next time a
   * row exists for it.
   */
  async recordDependencyAdded(
    projectId: string,
    taskId: string,
    requesterActorId: string,
    tx?: Prisma.TransactionClient,
    origin: AuditOrigin = 'UI',
  ) {
    return this.within(projectId, tx, (client) =>
      this.dependencyChangedLocked(
        client,
        projectId,
        taskId,
        requesterActorId,
        'DEPENDENCY_ADD',
        origin,
      ),
    );
  }

  /**
   * A dependency taken away in PM Hub (Roadmap IMPROVEMENT-01d2): the cell is
   * rendered from what the task depends on now, so the one removed is no longer
   * in it — the same write as an addition, which always lists the whole set.
   */
  async recordDependencyRemoved(
    projectId: string,
    taskId: string,
    requesterActorId: string,
    tx?: Prisma.TransactionClient,
    origin: AuditOrigin = 'UI',
  ) {
    return this.within(projectId, tx, (client) =>
      this.dependencyChangedLocked(
        client,
        projectId,
        taskId,
        requesterActorId,
        'DEPENDENCY_REMOVE',
        origin,
      ),
    );
  }

  private async dependencyChangedLocked(
    tx: Prisma.TransactionClient,
    projectId: string,
    taskId: string,
    requesterActorId: string,
    trigger: 'DEPENDENCY_ADD' | 'DEPENDENCY_REMOVE',
    origin: AuditOrigin,
  ): Promise<Task> {
    const project = await tx.project.findUniqueOrThrow({
      where: { id: projectId },
    });
    const task = await tx.task.findUniqueOrThrow({
      where: { id: taskId },
      include: {
        dependencies: {
          include: { dependsOnTask: { select: { externalId: true } } },
        },
      },
    });
    if (!task.externalId) {
      return task;
    }

    const roadmapContent = await this.repositoryProvider.readFile(
      project.docsPath,
      DOCUMENT_FILENAMES.ROADMAP,
    );
    const written = replaceRoadmapRowCells(roadmapContent, task.externalId, {
      'Depends on': renderDependsOnCell(task.dependencies),
    });
    if (!written || written.replaced.length === 0) {
      // No table holds this row (removed, or it's a Blocked row, which has
      // no "Depends on" column) — nothing to write.
      return task;
    }

    await this.repositoryProvider.writeFile(
      project.docsPath,
      DOCUMENT_FILENAMES.ROADMAP,
      written.markdown,
    );
    await this.recordDocumentRevision(
      tx,
      projectId,
      'ROADMAP',
      DOCUMENT_FILENAMES.ROADMAP,
      written.markdown,
      origin,
    );

    const writtenRow = this.roadmapParser
      .parseTolerant(written.markdown)
      .rows.find((row) => row.externalId === task.externalId);
    let result: Task = task;
    if (writtenRow) {
      result = await tx.task.update({
        where: { id: task.id },
        data: {
          lastSyncedContentHash: rowContentHash(writtenRow),
          lastSyncedAt: new Date(),
        },
      });
    }
    // The cell now lists every dependency of the task, so the document has
    // seen them all — which is what lets sync later tell a dependency it
    // dropped from one it never had (Roadmap GAP-35e).
    await tx.taskDependency.updateMany({
      where: { taskId: task.id },
      data: { inDocument: true },
    });

    await this.audit.record(
      {
        projectId,
        actorId: requesterActorId,
        entityType: 'Task',
        entityId: task.id,
        operation: 'WRITE_BACK',
        origin,
        newValue: { trigger },
      },
      tx,
    );

    return result;
  }

  private async removalLocked(
    tx: Prisma.TransactionClient,
    projectId: string,
    taskId: string,
    requesterActorId: string,
    origin: AuditOrigin,
  ) {
    const project = await tx.project.findUniqueOrThrow({
      where: { id: projectId },
    });
    const task = await tx.task.findUniqueOrThrow({ where: { id: taskId } });
    if (!task.externalId) {
      return task;
    }
    const actor = await tx.actor.findUnique({
      where: { id: requesterActorId },
      include: LEDGER_NAME_INCLUDE,
    });

    const roadmapContent = await this.repositoryProvider.readFile(
      project.docsPath,
      DOCUMENT_FILENAMES.ROADMAP,
    );

    // The latest skill has no state for a removed task, and its `check`
    // refuses a ledger ID that is in neither Roadmap.md nor Features.md, so a
    // project documented with it gets no entry (Roadmap GAP-37b); the audit
    // trail below still records the removal.
    if (!usesSkillLedger(roadmapContent)) {
      const agentslogContent = await this.repositoryProvider.readFile(
        project.docsPath,
        DOCUMENT_FILENAMES.AGENTSLOG,
      );
      const updatedAgentslog = appendAgentslogEntry(agentslogContent, {
        timestampIso: new Date().toISOString(),
        agentName: ledgerNameOf(actor),
        taskExternalId: task.externalId,
        statusWord: 'REMOVED',
        summary: `Removed: ${task.title}`,
        files: '—',
        verify: '—',
        followUp: '—',
      });
      await this.repositoryProvider.writeFile(
        project.docsPath,
        DOCUMENT_FILENAMES.AGENTSLOG,
        updatedAgentslog,
      );
      await this.recordDocumentRevision(
        tx,
        projectId,
        'AGENTSLOG',
        DOCUMENT_FILENAMES.AGENTSLOG,
        updatedAgentslog,
        origin,
      );
    }

    const updatedRoadmap = removeRoadmapRow(roadmapContent, task.externalId);
    if (updatedRoadmap !== null) {
      await this.repositoryProvider.writeFile(
        project.docsPath,
        DOCUMENT_FILENAMES.ROADMAP,
        updatedRoadmap,
      );
      await this.recordDocumentRevision(
        tx,
        projectId,
        'ROADMAP',
        DOCUMENT_FILENAMES.ROADMAP,
        updatedRoadmap,
        origin,
      );
    }

    await this.audit.record(
      {
        projectId,
        actorId: requesterActorId,
        entityType: 'Task',
        entityId: task.id,
        operation: 'WRITE_BACK',
        origin,
        newValue: { trigger: 'REMOVED', rowRemoved: updatedRoadmap !== null },
      },
      tx,
    );
    return task;
  }

  /**
   * How a YAML document names where a task sits (its `parent`): its parent
   * task, else its epic, else its phase (Roadmap GAP-35d). `ref` is null for a
   * task that sits nowhere; the whole result is undefined when the place is
   * something the document has no id for — an epic or phase made in the app.
   */
  private async hierarchyRef(
    tx: Prisma.TransactionClient,
    placement: {
      parentTaskId: string | null;
      epicId: string | null;
      phaseId: string | null;
    },
  ): Promise<{ ref: string | null; underTask: boolean } | undefined> {
    if (placement.parentTaskId) {
      const parent = await tx.task.findUnique({
        where: { id: placement.parentTaskId },
        select: { externalId: true },
      });
      return parent?.externalId
        ? { ref: parent.externalId, underTask: true }
        : undefined;
    }
    if (placement.epicId) {
      const epic = await tx.epic.findUnique({
        where: { id: placement.epicId },
        select: { externalId: true },
      });
      return epic?.externalId
        ? { ref: epic.externalId, underTask: false }
        : undefined;
    }
    if (placement.phaseId) {
      const phase = await tx.phase.findUnique({
        where: { id: placement.phaseId },
        select: { externalId: true },
      });
      return phase?.externalId
        ? { ref: phase.externalId, underTask: false }
        : undefined;
    }
    return { ref: null, underTask: false };
  }

  private async fieldEditLocked(
    tx: Prisma.TransactionClient,
    projectId: string,
    taskId: string,
    previous: RoadmapFieldEdit,
    requesterActorId: string,
    origin: AuditOrigin,
  ) {
    const project = await tx.project.findUniqueOrThrow({
      where: { id: projectId },
    });
    const task = await tx.task.findUniqueOrThrow({ where: { id: taskId } });
    if (!task.externalId) {
      return task;
    }
    const externalId = task.externalId;

    const roadmapContent = await this.repositoryProvider.readFile(
      project.docsPath,
      DOCUMENT_FILENAMES.ROADMAP,
    );
    const currentRow = this.roadmapParser
      .parseTolerant(roadmapContent)
      .rows.find((row) => row.externalId === externalId);
    if (!currentRow) {
      // No row to edit: the document dropped it, which sync owns (step 6).
      return task;
    }

    const roadmapDocument = await tx.document.findUnique({
      where: { projectId_kind: { projectId, kind: 'ROADMAP' } },
    });
    const drifted =
      roadmapDocument?.lastKnownHash !==
      createHash('sha256').update(roadmapContent).digest('hex');

    const yamlDocument = looksLikeNewFormatRoadmap(roadmapContent);
    // Where the task sits, as the document names it, before and after the edit
    // (Roadmap GAP-35d). Left out when the target has no id in the document
    // (an epic made in the app): there is nothing to write.
    const before: Record<string, unknown> = { ...previous };
    let hierarchyNext: string | undefined;
    if (yamlDocument && previous.hierarchy) {
      const now = await this.hierarchyRef(tx, task);
      if (now) {
        hierarchyNext = now.ref ?? '';
        before.hierarchy =
          (await this.hierarchyRef(tx, previous.hierarchy))?.ref ?? '';
      }
    }
    const edits = [
      {
        field: 'title',
        header: 'Outcome',
        current: currentRow.outcome,
        next: task.title,
      },
      {
        field: 'acceptanceCriteria',
        header: 'Acceptance check',
        current: currentRow.acceptanceCheck,
        next: task.acceptanceCriteria ?? '',
      },
      // Only an entry of the YAML format has a priority and a progress; for a
      // table there is nowhere to write them, and comparing against a cell
      // that cannot exist would only look like a drift (Roadmap GAP-35c).
      ...(hierarchyNext !== undefined
        ? ([
            {
              field: 'hierarchy',
              header: 'Parent',
              current: currentRow.parentRef ?? '',
              next: hierarchyNext,
            },
          ] as const)
        : []),
      ...(yamlDocument
        ? ([
            {
              field: 'priority',
              header: 'Priority',
              current: currentRow.priority ?? '',
              next: task.priority ?? '',
            },
            {
              field: 'progressPercent',
              header: 'Progress',
              current: String(currentRow.progress ?? ''),
              next: String(task.progressPercent ?? ''),
            },
          ] as const)
        : []),
    ] as const;
    const cells: Record<string, string> = {};
    const deferred: string[] = [];
    for (const edit of edits) {
      if (!(edit.field in previous)) {
        continue;
      }
      // Once the document changed since PM Hub last saw it, a cell that no
      // longer holds the pre-edit value was edited on the document side too:
      // never overwrite it — sync raises it as CONCURRENT_FIELD_EDIT (step 5).
      const preEdit = sanitizeField(String(before[edit.field] ?? ''));
      if (drifted && (edit.current ?? '') !== preEdit) {
        deferred.push(edit.field);
        continue;
      }
      cells[edit.header] = edit.next;
    }

    // The status of a move that adds no ledger entry (Roadmap BUG-29), with the same drift rule, compared
    // in the document's own vocabulary: its TODO already covers PENDIENTE and ASIGNADA. A state the board
    // has no column for (PAUSE, an IDEA entry) is the document's, and stays.
    if (
      previous.status &&
      previous.status !== task.status &&
      currentRow.statusMapped
    ) {
      if (drifted && rowStatusDiffers(currentRow, previous.status)) {
        deferred.push('status');
      } else {
        cells.Status = task.status;
      }
    }

    let updatedMarkdown = roadmapContent;
    const writtenFields: string[] = [];
    if (Object.keys(cells).length > 0) {
      const replaced = replaceRoadmapRowCells(
        roadmapContent,
        externalId,
        cells,
      );
      if (replaced && replaced.replaced.length > 0) {
        updatedMarkdown = replaced.markdown;
        writtenFields.push(
          ...edits
            .filter((edit) => replaced.replaced.includes(edit.header))
            .map((edit) => edit.field),
          ...(replaced.replaced.includes('Status') ? ['status'] : []),
        );
      }
    }

    // The assignee (Roadmap GAP-35a): same drift rule as the cells above — if
    // the document changed since PM Hub last saw it and its owner is no longer
    // the pre-edit assignee, it was reassigned there too, so it is left for
    // sync to contest instead of being overwritten.
    if ('assignee' in previous && task.assigneeActorId) {
      const assignee = await tx.actor.findUnique({
        where: { id: task.assigneeActorId },
      });
      const documentOwner = normalizeOwnerName(currentRow.ownerName ?? '');
      const preEditOwner = normalizeOwnerName(previous.assignee ?? '');
      if (assignee && drifted && documentOwner !== preEditOwner) {
        deferred.push('assignee');
      } else if (assignee) {
        const withOwner = replaceRoadmapOwner(
          updatedMarkdown,
          externalId,
          { name: assignee.displayName, kind: assignee.kind },
          new Date().toISOString(),
        );
        if (withOwner !== null) {
          updatedMarkdown = withOwner;
          writtenFields.push('assignee');
        }
      }
    }

    // A removed member (Roadmap GAP-63): their name leaves the owner, and nobody else's does, so a
    // document that already gave the task to somebody else needs no drift rule.
    if (previous.releasedBy && !task.assigneeActorId) {
      const withoutThem = removeRoadmapOwner(
        updatedMarkdown,
        externalId,
        previous.releasedBy,
        new Date().toISOString(),
      );
      if (withoutThem !== null) {
        updatedMarkdown = withoutThem;
        writtenFields.push('assignee');
      }
    }

    if (writtenFields.length === 0) {
      if (deferred.length > 0) {
        await this.audit.record(
          {
            projectId,
            actorId: requesterActorId,
            entityType: 'Task',
            entityId: task.id,
            operation: 'WRITE_BACK_DEFERRED',
            origin,
            newValue: { trigger: 'FIELD_EDIT', deferred },
          },
          tx,
        );
      }
      return task;
    }

    // A skill row says TODO before and after an assignment: nothing to write, but the row still records it.
    const changed = updatedMarkdown !== roadmapContent;
    if (changed) {
      await this.repositoryProvider.writeFile(
        project.docsPath,
        DOCUMENT_FILENAMES.ROADMAP,
        updatedMarkdown,
      );
      await this.recordDocumentRevision(
        tx,
        projectId,
        'ROADMAP',
        DOCUMENT_FILENAMES.ROADMAP,
        updatedMarkdown,
        origin,
      );
    }

    // The written row becomes the baseline only if the row carried no
    // unreconciled document-side change: otherwise sync must still see — and
    // apply or contest — what the document changed in the row's other cells.
    let result = task;
    const writtenRow = this.roadmapParser
      .parseTolerant(updatedMarkdown)
      .rows.find((row) => row.externalId === externalId);
    if (
      writtenRow &&
      deferred.length === 0 &&
      task.lastSyncedContentHash === rowContentHash(currentRow)
    ) {
      // The window in which local edits count as unsynced closes only if the row now says the task's
      // status: a move it does not record (QA, in a project without the ledger handoff) must still be
      // defended (Roadmap BUG-29). A row with no status the board reads says nothing, so there an
      // assignment keeps the window open.
      const statusRecorded = writtenRow.statusMapped
        ? !rowStatusDiffers(writtenRow, task.status)
        : !writtenFields.includes('assignee');
      result = await tx.task.update({
        where: { id: task.id },
        data: {
          lastSyncedContentHash: rowContentHash(writtenRow),
          ...(statusRecorded ? { lastSyncedAt: new Date() } : {}),
          // The owner as the document now names it: sync tells a document-side
          // reassignment from a local one by comparing against this.
          rawOwner: writtenRow.rawOwner ?? null,
        },
      });
    }

    if (changed) {
      await this.audit.record(
        {
          projectId,
          actorId: requesterActorId,
          entityType: 'Task',
          entityId: task.id,
          operation: 'WRITE_BACK',
          origin,
          newValue: {
            trigger: 'FIELD_EDIT',
            fields: writtenFields,
            ...(deferred.length > 0 ? { deferred } : {}),
          },
        },
        tx,
      );
    }

    return result;
  }

  /**
   * A removed member's open tasks are nobody's: their rows stop naming them (Roadmap GAP-63), and
   * those that went back to PENDIENTE say that too (Roadmap BUG-29).
   */
  @OnEvent(MEMBER_TASKS_RELEASED_EVENT)
  async recordRelease(event: MemberTasksReleasedEvent) {
    for (const task of event.tasks) {
      try {
        await this.recordFieldEdit(
          event.projectId,
          task.id,
          {
            releasedBy: event.formerNames,
            ...(task.returnedToBacklog ? { status: TaskStatus.ASIGNADA } : {}),
          },
          event.byActorId,
          undefined,
          event.origin,
        );
      } catch (error) {
        // The removal stands: a document that cannot be written must not keep somebody in a project.
        this.logger.error(
          `Task ${task.id} was released but its Roadmap row could not be written: ${String(error)}`,
        );
      }
    }
  }

  private async writeBackLocked(
    tx: Prisma.TransactionClient,
    projectId: string,
    taskId: string,
    trigger: WriteBackTrigger,
    requesterActorId: string,
    origin: AuditOrigin,
    note?: string,
  ) {
    const project = await tx.project.findUniqueOrThrow({
      where: { id: projectId },
    });
    let task = await tx.task.findUniqueOrThrow({ where: { id: taskId } });

    if (!task.externalId) {
      const externalId = `PMH-${project.nextTaskSeq}`;
      await tx.project.update({
        where: { id: projectId },
        data: { nextTaskSeq: { increment: 1 } },
      });
      task = await tx.task.update({
        where: { id: taskId },
        data: { externalId },
      });
    }
    const externalId = task.externalId!;

    const actor = await tx.actor.findUnique({
      where: { id: requesterActorId },
      include: LEDGER_NAME_INCLUDE,
    });

    // Read first: which format the document is in decides what the ledger
    // entry may say.
    const roadmapContent = await this.repositoryProvider.readFile(
      project.docsPath,
      DOCUMENT_FILENAMES.ROADMAP,
    );

    // Step 3: Agentslog entry appended first — preserves "a terminal log
    // entry exists before a row can vanish" even across a mid-write crash.
    const agentslogContent = await this.repositoryProvider.readFile(
      project.docsPath,
      DOCUMENT_FILENAMES.AGENTSLOG,
    );
    const timestampIso = new Date().toISOString();
    // The string the skill compares to say who holds a task, not the display name (Roadmap TASK-04).
    const requesterName = ledgerNameOf(actor);
    let updatedAgentslog: string | null;
    if (usesSkillLedger(roadmapContent)) {
      // The latest skill's ledger knows three states and its `check` rejects
      // anything else (Roadmap GAP-37b); an event with no state writes none.
      const assignee = task.assigneeActorId
        ? await tx.actor.findUnique({
            where: { id: task.assigneeActorId },
            include: LEDGER_NAME_INCLUDE,
          })
        : null;
      // The review stage goes into the ledger only for a project that asked for it and whose skill
      // accepts it (Roadmap TASK-08); the reviewer it names is whoever the move to QA asked.
      const qaHandoff =
        project.ledgerQaHandoff && acceptsReviewEntries(roadmapContent);
      const reviewer =
        qaHandoff && task.reviewerActorId
          ? await tx.actor.findUnique({
              where: { id: task.reviewerActorId },
              include: LEDGER_NAME_INCLUDE,
            })
          : null;
      const entries = skillLedgerEntries({
        trigger,
        timestampIso,
        taskExternalId: externalId,
        title: task.title,
        requesterName,
        assigneeName: assignee ? ledgerNameOf(assignee) : null,
        history: this.agentslogParser
          .parse(agentslogContent)
          .entries.filter((entry) => entry.taskExternalId === externalId),
        qaHandoff,
        reviewerName: reviewer ? ledgerNameOf(reviewer) : null,
        note,
      });
      updatedAgentslog = entries.length
        ? entries.reduce(
            (content, entry) => appendAgentslogEntry(content, entry),
            agentslogContent,
          )
        : null;
    } else if (trigger === 'RESTORED' || trigger === 'STATUS_QA') {
      // Neither has a state in these documents: the row carries a move to QA, and a restored one has its history.
      updatedAgentslog = null;
    } else {
      updatedAgentslog = appendAgentslogEntry(agentslogContent, {
        timestampIso,
        agentName: requesterName,
        taskExternalId: externalId,
        statusWord: statusWordFor(trigger),
        summary: summaryFor(trigger, task.title),
        files: '—',
        verify: '—',
        followUp: '—',
      });
    }
    if (updatedAgentslog !== null) {
      await this.repositoryProvider.writeFile(
        project.docsPath,
        DOCUMENT_FILENAMES.AGENTSLOG,
        updatedAgentslog,
      );
      await this.recordDocumentRevision(
        tx,
        projectId,
        'AGENTSLOG',
        DOCUMENT_FILENAMES.AGENTSLOG,
        updatedAgentslog,
        origin,
      );
    }

    // Steps 4-6: Roadmap row, in whichever table already holds it (Roadmap
    // GAP-19) — falling back to Active only for a brand-new row.
    const roadmapDocument = await tx.document.findUnique({
      where: { projectId_kind: { projectId, kind: 'ROADMAP' } },
    });
    const currentHash = createHash('sha256')
      .update(roadmapContent)
      .digest('hex');

    if (
      roadmapDocument?.lastKnownHash &&
      roadmapDocument.lastKnownHash !== currentHash
    ) {
      const { rows } = this.roadmapParser.parseTolerant(roadmapContent);
      const currentRow = rows.find((row) => row.externalId === externalId);
      if (currentRow && rowStatusDiffers(currentRow, task.status)) {
        const conflict = await tx.conflict.create({
          data: {
            projectId,
            kind: 'WRITE_BACK_COLLISION',
            entityType: 'Task',
            entityId: task.id,
            localVersion: { status: task.status } as Prisma.InputJsonValue,
            externalVersion: {
              status: currentRow.statusMapped,
            } as Prisma.InputJsonValue,
          },
        });
        await this.audit.recordConflictDetected(conflict, 'SYSTEM', tx);
        await this.audit.record(
          {
            projectId,
            actorId: requesterActorId,
            entityType: 'Task',
            entityId: task.id,
            operation: 'WRITE_BACK_AGENTSLOG_ONLY',
            origin,
            newValue: { trigger },
          },
          tx,
        );
        return task;
      }
    }

    // The Owner cell reflects the task's assignee, not whoever triggered
    // this write-back (docs/synchronization.md step 4) — those are often
    // different actors (e.g. an OWNER reassigning locked work to someone
    // else writes the new assignee's name, not their own).
    const assignee = task.assigneeActorId
      ? await tx.actor.findUnique({ where: { id: task.assigneeActorId } })
      : null;
    const owner: RoadmapOwner | null = assignee
      ? { name: assignee.displayName, kind: assignee.kind }
      : null;
    // Fetched fresh rather than carried on `task` (Roadmap GAP-22): a
    // lifecycle write-back must render the task's actual current
    // dependencies, not blank the cell — this row already exists, so the
    // document may well have a "Depends on" value a status change etc.
    // must not silently erase.
    const dependencies = await tx.taskDependency.findMany({
      where: { taskId: task.id },
      include: { dependsOnTask: { select: { externalId: true } } },
    });
    const hierarchy = await this.hierarchyRef(tx, task);
    const updatedRoadmap = upsertLifecycleRoadmapRow(
      roadmapContent,
      externalId,
      {
        // The title the document holds: a normalized one is PM Hub's display
        // title, and the document is never written by normalization (Roadmap
        // GAP-39d) — a status change must not turn its long title into it.
        outcome: sourceTitleOf(task),
        acceptanceCheck: task.acceptanceCriteria ?? '',
        status: task.status, // verbatim Kanban state (ADR-002) — never mapped back to TODO/DONE
        owner,
        dependsOn: renderDependsOnCell(dependencies),
        priority: task.priority,
        progress: task.progressPercent,
        parent: hierarchy?.ref ?? null,
        subtask: hierarchy?.underTask ?? false,
      },
    );
    await this.repositoryProvider.writeFile(
      project.docsPath,
      DOCUMENT_FILENAMES.ROADMAP,
      updatedRoadmap,
    );
    await this.recordDocumentRevision(
      tx,
      projectId,
      'ROADMAP',
      DOCUMENT_FILENAMES.ROADMAP,
      updatedRoadmap,
      origin,
    );

    // The row now on disk is exactly what PM Hub just rendered, so it becomes
    // the task's last known external version: sync must not mistake our own
    // write for a document-side change, nor this task's earlier UI edits
    // (already reflected in the row) for still-contested ones.
    const writtenRow = this.roadmapParser
      .parseTolerant(updatedRoadmap)
      .rows.find((row) => row.externalId === externalId);
    if (writtenRow) {
      task = await tx.task.update({
        where: { id: task.id },
        data: {
          lastSyncedContentHash: rowContentHash(writtenRow),
          lastSyncedAt: new Date(),
          rawOwner: writtenRow.rawOwner ?? null,
        },
      });
    }

    await this.audit.record(
      {
        projectId,
        actorId: requesterActorId,
        entityType: 'Task',
        entityId: task.id,
        operation: 'WRITE_BACK',
        origin,
        newValue: { trigger },
      },
      tx,
    );

    return task;
  }

  private async recordDocumentRevision(
    tx: Prisma.TransactionClient,
    projectId: string,
    kind: DocumentKind,
    filePath: string,
    content: string,
    origin: AuditOrigin,
  ) {
    const hash = createHash('sha256').update(content).digest('hex');
    const document = await tx.document.upsert({
      where: { projectId_kind: { projectId, kind } },
      update: {},
      create: { projectId, kind, filePath },
    });
    await tx.documentRevision.create({
      data: {
        documentId: document.id,
        contentHash: hash,
        rawContent: content,
        source: revisionSourceOf(origin),
      },
    });
    await tx.document.update({
      where: { id: document.id },
      data: { lastKnownHash: hash, lastSyncedAt: new Date() },
    });
  }
}

/** What a revision says wrote it: the API for an API key's call, the application for every other one (the sync writes its own). */
function revisionSourceOf(origin: AuditOrigin): 'UI' | 'API' {
  return origin === 'API' ? 'API' : 'UI';
}

type LegacyLedgerTrigger = Exclude<WriteBackTrigger, 'RESTORED' | 'STATUS_QA'>;

function statusWordFor(trigger: LegacyLedgerTrigger): string {
  switch (trigger) {
    case 'CREATED':
      return 'CREATED';
    case 'STATUS_EN_DESARROLLO':
      return 'IN_PROGRESS';
    case 'STATUS_TERMINADA':
      return 'DONE';
    case 'LOCKED_REASSIGN':
      return 'REASSIGNED';
  }
}

function summaryFor(trigger: LegacyLedgerTrigger, title: string): string {
  switch (trigger) {
    case 'CREATED':
      return `Created: ${title}`;
    case 'STATUS_EN_DESARROLLO':
      return `Started: ${title}`;
    case 'STATUS_TERMINADA':
      return `Completed: ${title}`;
    case 'LOCKED_REASSIGN':
      return `Reassigned while in progress: ${title}`;
  }
}

/**
 * A task's full dependency set as a "Depends on" cell value — each
 * dependency by its resolved target's externalId, or its rawExternalRef when
 * unresolved. Sorted so the cell is stable across writes regardless of the
 * order dependencies were added in (avoids a spurious diff on every add).
 */
function renderDependsOnCell(
  dependencies: (TaskDependency & {
    dependsOnTask: { externalId: string | null } | null;
  })[],
): string {
  const ids = dependencies
    .map((d) => d.dependsOnTask?.externalId ?? d.rawExternalRef)
    .filter((id): id is string => Boolean(id))
    .sort();
  return ids.length > 0 ? ids.join(', ') : '—';
}
