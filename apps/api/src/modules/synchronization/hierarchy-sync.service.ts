import { Injectable } from '@nestjs/common';
import { TaskStatus, type Prisma } from '@prisma/client';
import { AuditService, diffFields } from '../audit/audit.service.js';
import {
  isStructuralEntry,
  reachesTask,
  resolvePlacements,
  type Placement,
} from '../roadmap/roadmap-hierarchy.util.js';
import type {
  ParsedRoadmapRow,
  StructureEntry,
} from '../roadmap/roadmap-parser.service.js';
import { COUNTS_TOWARDS_PROGRESS } from '../tasks/work-cards.util.js';
import { AgentslogIngestionService } from './agentslog-ingestion.service.js';
import { StructureRemovalService } from './structure-removal.service.js';

/** What a sync run counts of the hierarchy (Roadmap GAP-35d). */
export interface HierarchySummary {
  /** Phases and epics made from a PHASE or EPIC entry, or renamed or moved to follow one. */
  structureSynced: number;
  /** Tasks whose parent task, epic or phase was set to what the document says. */
  placementsChanged: number;
  /** Tasks a PHASE or EPIC entry had become before those were kept as phases and epics, removed. */
  structuralTasksRetired: number;
  /** Phases and epics removed because their entry left before their work was done (Roadmap GAP-78). */
  structureRemoved: number;
  /** Removed phases and epics brought back by their entry, or by a closing entry of the ledger. */
  structureRestored: number;
}

type LiveTask = Prisma.TaskGetPayload<object>;

/** What the hierarchy needs of a row of the document or of a heading of its Plan section. */
type Entry = Pick<
  ParsedRoadmapRow,
  'externalId' | 'entryType' | 'outcome' | 'parentRef'
>;

/**
 * The hierarchy of a YAML Roadmap (Roadmap GAP-35d): a PHASE or EPIC entry is a
 * Phase or an Epic, identified by the id of its entry, and every other entry
 * sits where its `parent` chain says — a subtask of its parent when that is
 * work, else in its epic and phase.
 *
 * The document owns this structure wherever it states it: a task whose entry
 * names a parent is placed there on every run, and one whose entry names none
 * is left as it is. No conflict is raised for it; a move is recorded as a
 * `ROADMAP_FIELD_UPDATE` with what it was and what it became. (A placement made
 * in PM Hub is written into the entry when it can be — `docs/synchronization.md`
 * — so the two agree, and the document is the tie-breaker when it could not be.)
 */
@Injectable()
export class HierarchySyncService {
  constructor(
    private readonly audit: AuditService,
    private readonly removal: StructureRemovalService,
    private readonly agentslogIngestion: AgentslogIngestionService,
  ) {}

  /**
   * Removes the task a PHASE or EPIC entry had become before those were kept as
   * phases and epics, so the entry is not counted, and shown on the board, as
   * work. Soft delete, like any removal: it stays in the history.
   */
  async retireStructuralTask(
    tx: Prisma.TransactionClient,
    task: LiveTask,
    summary: HierarchySummary,
  ): Promise<void> {
    if (task.deletedAt) {
      return;
    }
    const deletedAt = new Date();
    await tx.taskDependency.deleteMany({
      where: { OR: [{ taskId: task.id }, { dependsOnTaskId: task.id }] },
    });
    await tx.taskAssignment.updateMany({
      where: { taskId: task.id, unassignedAt: null },
      data: { unassignedAt: deletedAt },
    });
    // Its subtasks (made in the app) would otherwise hang from a task nobody
    // counts, and drop out of the progress with it; the placement below puts
    // them where the document says.
    await tx.task.updateMany({
      where: { parentTaskId: task.id },
      data: { parentTaskId: null },
    });
    await tx.task.update({
      where: { id: task.id },
      data: { deletedAt, removalCause: 'STRUCTURAL' },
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
        },
        newValue: { reason: 'the entry is a phase or an epic' },
      },
      tx,
    );
    summary.structuralTasksRetired += 1;
  }

  /** Brings the phases, the epics and the placement of every task in line with the document. */
  async reconcile(
    tx: Prisma.TransactionClient,
    projectId: string,
    rows: readonly ParsedRoadmapRow[],
    structure: readonly StructureEntry[],
    tasksByExternalId: ReadonlyMap<string, LiveTask>,
    summary: HierarchySummary,
  ): Promise<void> {
    // A document says its hierarchy with typed entries (YAML) or with the
    // headings of its Plan section (the skill's tables); the older tables say
    // none of it.
    const entries: readonly Entry[] = [...rows, ...structure];
    if (!entries.some((entry) => entry.entryType !== undefined)) {
      return;
    }
    const placements = resolvePlacements(
      entries.map((entry) => ({
        externalId: entry.externalId,
        entryType: entry.entryType,
        parentRef: entry.parentRef,
      })),
    );
    const phaseIds = await this.syncPhases(
      tx,
      projectId,
      entries.filter((entry) => entry.entryType === 'PHASE'),
      summary,
    );
    const epicIds = await this.syncEpics(
      tx,
      projectId,
      entries.filter((entry) => entry.entryType === 'EPIC'),
      placements,
      phaseIds,
      summary,
    );
    await this.placeTasks(
      tx,
      projectId,
      rows,
      placements,
      tasksByExternalId,
      phaseIds,
      epicIds,
      summary,
    );
  }

  /** The ids of the project's phases by entry id, after creating or renaming those the document names. */
  private async syncPhases(
    tx: Prisma.TransactionClient,
    projectId: string,
    entries: readonly Entry[],
    summary: HierarchySummary,
  ): Promise<Map<string, string>> {
    const known = new Map(
      (
        await tx.phase.findMany({
          where: { projectId, externalId: { not: null } },
        })
      ).map((phase) => [phase.externalId!, phase]),
    );
    const ids = new Map([...known].map(([key, phase]) => [key, phase.id]));
    let order =
      (
        await tx.phase.aggregate({
          where: { projectId },
          _max: { order: true },
        })
      )._max.order ?? 0;
    for (const entry of entries) {
      const name = entry.outcome ?? entry.externalId;
      const phase = known.get(entry.externalId);
      if (!phase) {
        order += 1;
        const created = await tx.phase.create({
          data: { projectId, externalId: entry.externalId, name, order },
        });
        ids.set(entry.externalId, created.id);
        await this.audit.record(
          {
            projectId,
            entityType: 'Phase',
            entityId: created.id,
            operation: 'CREATE',
            origin: 'ROADMAP',
            newValue: { externalId: entry.externalId, name },
          },
          tx,
        );
        summary.structureSynced += 1;
        continue;
      }
      if (phase.entryLeftAt) {
        if (phase.deletedAt) {
          await this.removal.restorePhase(tx, phase);
          summary.structureRestored += 1;
        }
        await tx.phase.update({
          where: { id: phase.id },
          data: { entryLeftAt: null },
        });
      }
      if (phase.name !== name) {
        await tx.phase.update({ where: { id: phase.id }, data: { name } });
        await this.audit.record(
          {
            projectId,
            entityType: 'Phase',
            entityId: phase.id,
            operation: 'UPDATE',
            origin: 'ROADMAP',
            previousValue: { name: phase.name },
            newValue: { name },
          },
          tx,
        );
        summary.structureSynced += 1;
      }
    }
    return ids;
  }

  /** The ids of the project's epics by entry id, after creating, renaming or moving to a phase those the document names. */
  private async syncEpics(
    tx: Prisma.TransactionClient,
    projectId: string,
    entries: readonly Entry[],
    placements: ReadonlyMap<string, Placement>,
    phaseIds: ReadonlyMap<string, string>,
    summary: HierarchySummary,
  ): Promise<Map<string, string>> {
    const known = new Map(
      (
        await tx.epic.findMany({
          where: { projectId, externalId: { not: null } },
        })
      ).map((epic) => [epic.externalId!, epic]),
    );
    const ids = new Map([...known].map(([key, epic]) => [key, epic.id]));
    let order =
      (await tx.epic.aggregate({ where: { projectId }, _max: { order: true } }))
        ._max.order ?? 0;
    for (const entry of entries) {
      const name = entry.outcome ?? entry.externalId;
      // Undefined: the document names no phase for it, which changes nothing.
      const phaseEntry = placements.get(entry.externalId)?.phase;
      const phaseId = phaseEntry ? phaseIds.get(phaseEntry) : undefined;
      const epic = known.get(entry.externalId);
      if (!epic) {
        order += 1;
        const created = await tx.epic.create({
          data: {
            projectId,
            externalId: entry.externalId,
            name,
            order,
            phaseId: phaseId ?? null,
          },
        });
        ids.set(entry.externalId, created.id);
        await this.audit.record(
          {
            projectId,
            entityType: 'Epic',
            entityId: created.id,
            operation: 'CREATE',
            origin: 'ROADMAP',
            newValue: {
              externalId: entry.externalId,
              name,
              phaseId: phaseId ?? null,
            },
          },
          tx,
        );
        summary.structureSynced += 1;
        continue;
      }
      if (epic.entryLeftAt) {
        if (epic.deletedAt) {
          await this.removal.restoreEpic(tx, epic);
          summary.structureRestored += 1;
        }
        await tx.epic.update({
          where: { id: epic.id },
          data: { entryLeftAt: null },
        });
      }
      const diff = diffFields(
        { name: epic.name, phaseId: epic.phaseId },
        {
          name,
          ...(phaseId !== undefined ? { phaseId } : {}),
        },
      );
      if (diff) {
        await tx.epic.update({
          where: { id: epic.id },
          data: diff.newValue,
        });
        await this.audit.record(
          {
            projectId,
            entityType: 'Epic',
            entityId: epic.id,
            operation: 'UPDATE',
            origin: 'ROADMAP',
            ...diff,
          },
          tx,
        );
        summary.structureSynced += 1;
      }
    }
    return ids;
  }

  /**
   * Takes out of the views the phases and epics whose entry has left the document before their work was
   * done, and brings back a removed one the ledger closes afterwards (Roadmap GAP-78, ADR-042). It runs
   * once every row of the run is settled, so what is tallied is what the run left. Keeping or removing is
   * decided when the entry is first found gone: a finished phase taken out of the file stays whatever
   * happens to its tasks later. An entry the run could not read counts as there, and a document that
   * states nothing at all (no row, no heading, no unreadable entry) removes nothing: it is a file that
   * was emptied or cut short, not a Roadmap that dropped its phases.
   */
  async removeLeft(
    tx: Prisma.TransactionClient,
    projectId: string,
    rows: readonly ParsedRoadmapRow[],
    structure: readonly StructureEntry[],
    unreadableIds: ReadonlySet<string>,
    summary: HierarchySummary,
  ): Promise<void> {
    const entries: readonly Entry[] = [...rows, ...structure];
    if (entries.length === 0 && unreadableIds.size === 0) {
      return;
    }
    const isGone = (type: 'PHASE' | 'EPIC') => {
      const there = new Set(
        entries
          .filter((entry) => entry.entryType === type)
          .map((entry) => entry.externalId),
      );
      return (record: {
        externalId: string | null;
        deletedAt: Date | null;
        entryLeftAt: Date | null;
      }) =>
        !there.has(record.externalId!) &&
        !unreadableIds.has(record.externalId!) &&
        // Kept when it left: nothing is left to decide.
        (record.entryLeftAt === null || record.deletedAt !== null);
    };
    const where = { projectId, externalId: { not: null } };
    const phases = (await tx.phase.findMany({ where })).filter(isGone('PHASE'));
    const epics = (await tx.epic.findMany({ where })).filter(isGone('EPIC'));
    const closed = await this.agentslogIngestion.terminalTaskIds(
      tx,
      projectId,
      [...phases, ...epics].map((record) => record.externalId!),
    );
    const finished = async (externalId: string, tasks: Prisma.TaskWhereInput) =>
      closed.has(externalId) || (await this.workIsDone(tx, projectId, tasks));

    // All decided before anything is taken down: removing an epic must not change the tally of its phase.
    const phaseVerdicts = [];
    for (const phase of phases.filter((record) => !record.deletedAt)) {
      const tasks = {
        OR: [{ phaseId: phase.id }, { epic: { phaseId: phase.id } }],
      };
      phaseVerdicts.push({
        phase,
        keep: await finished(phase.externalId!, tasks),
      });
    }
    const epicVerdicts = [];
    for (const epic of epics.filter((record) => !record.deletedAt)) {
      epicVerdicts.push({
        epic,
        keep: await finished(epic.externalId!, { epicId: epic.id }),
      });
    }

    // A removed one comes back when the ledger closes it, or when the work it held has been finished since.
    for (const phase of phases.filter((record) => record.deletedAt)) {
      if (
        closed.has(phase.externalId!) ||
        (await this.removal.heldWorkIsDone(tx, 'Phase', phase))
      ) {
        await this.removal.restorePhase(tx, phase);
        summary.structureRestored += 1;
      }
    }
    for (const epic of epics.filter((record) => record.deletedAt)) {
      if (
        closed.has(epic.externalId!) ||
        (await this.removal.heldWorkIsDone(tx, 'Epic', epic))
      ) {
        await this.removal.restoreEpic(tx, epic);
        summary.structureRestored += 1;
      }
    }
    for (const { phase, keep } of phaseVerdicts) {
      if (keep) {
        await tx.phase.update({
          where: { id: phase.id },
          data: { entryLeftAt: new Date() },
        });
      } else {
        await this.removal.removePhase(tx, phase);
        summary.structureRemoved += 1;
      }
    }
    for (const { epic, keep } of epicVerdicts) {
      if (keep) {
        await tx.epic.update({
          where: { id: epic.id },
          data: { entryLeftAt: new Date() },
        });
      } else {
        await this.removal.removeEpic(tx, epic);
        summary.structureRemoved += 1;
      }
    }
  }

  /** Whether the tasks hold work, and all of it is done. */
  private async workIsDone(
    tx: Prisma.TransactionClient,
    projectId: string,
    tasks: Prisma.TaskWhereInput,
  ): Promise<boolean> {
    const found = await tx.task.findMany({
      where: { projectId, AND: [COUNTS_TOWARDS_PROGRESS, tasks] },
      select: { status: true },
    });
    return (
      found.length > 0 &&
      found.every((task) => task.status === TaskStatus.TERMINADA)
    );
  }

  private async placeTasks(
    tx: Prisma.TransactionClient,
    projectId: string,
    rows: readonly ParsedRoadmapRow[],
    placements: ReadonlyMap<string, Placement>,
    tasksByExternalId: ReadonlyMap<string, LiveTask>,
    phaseIds: ReadonlyMap<string, string>,
    epicIds: ReadonlyMap<string, string>,
    summary: HierarchySummary,
  ): Promise<void> {
    // Every live task's parent, kept current as tasks are moved, so that a
    // placement that would make a task its own ancestor is refused whatever
    // the tasks in between are (some may not be in the document at all).
    const parentOf = new Map(
      (
        await tx.task.findMany({
          where: { projectId, deletedAt: null },
          select: { id: true, parentTaskId: true },
        })
      ).map((task) => [task.id, task.parentTaskId]),
    );
    for (const row of rows) {
      const placement = placements.get(row.externalId);
      const task = tasksByExternalId.get(row.externalId);
      if (!placement || !task || task.deletedAt || isStructuralEntry(row)) {
        continue;
      }
      const parent = placement.parentTask
        ? tasksByExternalId.get(placement.parentTask)
        : undefined;
      const epicId = placement.epic ? epicIds.get(placement.epic) : undefined;
      const phaseId = placement.phase
        ? phaseIds.get(placement.phase)
        : undefined;
      // A part of the chain PM Hub has nothing for (its parent task was
      // removed, say): the document names something that cannot be linked.
      if (
        (placement.parentTask && (!parent || parent.deletedAt)) ||
        (placement.epic && !epicId) ||
        (placement.phase && !phaseId)
      ) {
        continue;
      }
      const desired = {
        parentTaskId: parent?.id ?? null,
        epicId: epicId ?? null,
        phaseId: phaseId ?? null,
      };
      const diff = diffFields(
        {
          parentTaskId: task.parentTaskId,
          epicId: task.epicId,
          phaseId: task.phaseId,
        },
        desired,
      );
      if (!diff) {
        continue;
      }
      if (
        desired.parentTaskId &&
        reachesTask(parentOf, desired.parentTaskId, task.id)
      ) {
        continue; // a loop through tasks the document does not list
      }
      await tx.task.update({ where: { id: task.id }, data: desired });
      await this.audit.record(
        {
          projectId,
          entityType: 'Task',
          entityId: task.id,
          operation: 'ROADMAP_FIELD_UPDATE',
          origin: 'ROADMAP',
          ...diff,
        },
        tx,
      );
      task.parentTaskId = desired.parentTaskId;
      task.epicId = desired.epicId;
      task.phaseId = desired.phaseId;
      parentOf.set(task.id, desired.parentTaskId);
      summary.placementsChanged += 1;
    }
  }
}
