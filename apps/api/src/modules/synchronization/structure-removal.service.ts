import { Injectable } from '@nestjs/common';
import { TaskStatus, type Epic, type Phase, type Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service.js';
import { COUNTS_TOWARDS_PROGRESS } from '../tasks/work-cards.util.js';

/** The reason the audit trail gives when a phase or an epic leaves with its entry. */
export const ENTRY_LEFT_REASON = 'its entry left the Roadmap';

/** What a removal took down, as its audit event names it. */
interface TakenDown {
  detachedTaskIds?: string[];
  detachedEpicIds?: string[];
  detachedTemplateIds?: string[];
}

/** The entry is gone and what that came to is removal, both as of now. */
const left = () => {
  const now = new Date();
  return { entryLeftAt: now, deletedAt: now };
};

const ids = (records: readonly { id: string }[]) =>
  records.map((record) => record.id);

/**
 * Removing a phase or an epic because its Roadmap entry left, and bringing it back (Roadmap GAP-78,
 * ADR-042). While it is removed nothing points to it, so no view has to know about it; what pointed to it
 * is named in the audit event, and goes back unless it has been put somewhere else by then.
 */
@Injectable()
export class StructureRemovalService {
  constructor(private readonly audit: AuditService) {}

  async removePhase(tx: Prisma.TransactionClient, phase: Phase): Promise<void> {
    const where = { phaseId: phase.id };
    const tasks = await tx.task.findMany({ where, select: { id: true } });
    const epics = await tx.epic.findMany({ where, select: { id: true } });
    await tx.task.updateMany({ where, data: { phaseId: null } });
    await tx.epic.updateMany({ where, data: { phaseId: null } });
    await tx.phase.update({
      where: { id: phase.id },
      data: left(),
    });
    await this.recordRemoval(tx, 'Phase', phase, {
      detachedTaskIds: ids(tasks),
      detachedEpicIds: ids(epics),
    });
  }

  async removeEpic(tx: Prisma.TransactionClient, epic: Epic): Promise<void> {
    const where = { epicId: epic.id };
    const tasks = await tx.task.findMany({ where, select: { id: true } });
    const templates = await tx.template.findMany({
      where,
      select: { id: true },
    });
    await tx.task.updateMany({ where, data: { epicId: null } });
    await tx.template.updateMany({ where, data: { epicId: null } });
    await tx.epic.update({
      where: { id: epic.id },
      data: left(),
    });
    await this.recordRemoval(tx, 'Epic', epic, {
      detachedTaskIds: ids(tasks),
      detachedTemplateIds: ids(templates),
    });
  }

  async restorePhase(
    tx: Prisma.TransactionClient,
    phase: Phase,
  ): Promise<void> {
    await tx.phase.update({
      where: { id: phase.id },
      data: { deletedAt: null },
    });
    const taken = await this.recordReturn(tx, 'Phase', phase);
    // The epics first: a task goes back only where its epic allows the phase.
    await tx.epic.updateMany({
      where: {
        projectId: phase.projectId,
        id: { in: taken.detachedEpicIds ?? [] },
        phaseId: null,
      },
      data: { phaseId: phase.id },
    });
    await tx.task.updateMany({
      where: {
        projectId: phase.projectId,
        id: { in: taken.detachedTaskIds ?? [] },
        phaseId: null,
        OR: [
          { epicId: null },
          { epic: { OR: [{ phaseId: null }, { phaseId: phase.id }] } },
        ],
      },
      data: { phaseId: phase.id },
    });
  }

  async restoreEpic(tx: Prisma.TransactionClient, epic: Epic): Promise<void> {
    await tx.epic.update({ where: { id: epic.id }, data: { deletedAt: null } });
    const taken = await this.recordReturn(tx, 'Epic', epic);
    await tx.task.updateMany({
      where: {
        projectId: epic.projectId,
        id: { in: taken.detachedTaskIds ?? [] },
        epicId: null,
        // A task that is in another phase by now stays out of an epic of this one.
        ...(epic.phaseId
          ? { OR: [{ phaseId: null }, { phaseId: epic.phaseId }] }
          : {}),
      },
      data: { epicId: epic.id },
    });
    await tx.template.updateMany({
      where: {
        projectId: epic.projectId,
        id: { in: taken.detachedTemplateIds ?? [] },
        epicId: null,
      },
      data: { epicId: epic.id },
    });
  }

  /**
   * Whether the work a removal let go has all been finished since: some of it still counts towards progress
   * and every part that does is TERMINADA. A task can be settled after its phase or epic was judged (a closing
   * entry arriving late, an approval in QA), and finished work is never left among the removed.
   */
  async heldWorkIsDone(
    tx: Prisma.TransactionClient,
    entityType: 'Phase' | 'Epic',
    record: Phase | Epic,
  ): Promise<boolean> {
    const taken = await this.lastRemoval(tx, entityType, record.id);
    const taskIds = new Set(taken.detachedTaskIds ?? []);
    const epicIds = taken.detachedEpicIds ?? [];
    // What a phase held through its epics: theirs now, or theirs when they were removed in their turn.
    for (const epicId of epicIds) {
      const epicTaken = await this.lastRemoval(tx, 'Epic', epicId);
      (epicTaken.detachedTaskIds ?? []).forEach((id) => taskIds.add(id));
    }
    const held = await tx.task.findMany({
      where: {
        projectId: record.projectId,
        AND: [
          COUNTS_TOWARDS_PROGRESS,
          { OR: [{ id: { in: [...taskIds] } }, { epicId: { in: epicIds } }] },
        ],
      },
      select: { status: true },
    });
    return (
      held.length > 0 &&
      held.every((task) => task.status === TaskStatus.TERMINADA)
    );
  }

  private recordRemoval(
    tx: Prisma.TransactionClient,
    entityType: 'Phase' | 'Epic',
    record: Phase | Epic,
    taken: TakenDown,
  ) {
    return this.audit.record(
      {
        projectId: record.projectId,
        entityType,
        entityId: record.id,
        operation: 'DELETE',
        origin: 'SYNC',
        previousValue: { externalId: record.externalId, name: record.name },
        newValue: {
          reason: ENTRY_LEFT_REASON,
          ...Object.fromEntries(
            Object.entries(taken).filter(([, list]) => list.length > 0),
          ),
        },
      },
      tx,
    );
  }

  /** Records the return, and answers what the removal it undoes had taken down. */
  private async recordReturn(
    tx: Prisma.TransactionClient,
    entityType: 'Phase' | 'Epic',
    record: Phase | Epic,
  ): Promise<TakenDown> {
    const taken = await this.lastRemoval(tx, entityType, record.id);
    await this.audit.record(
      {
        projectId: record.projectId,
        entityType,
        entityId: record.id,
        operation: 'RESTORE',
        origin: 'SYNC',
        newValue: { externalId: record.externalId, name: record.name },
      },
      tx,
    );
    return taken;
  }

  /** What the latest removal of a phase or an epic let go, as its audit event names it. */
  private async lastRemoval(
    tx: Prisma.TransactionClient,
    entityType: 'Phase' | 'Epic',
    entityId: string,
  ): Promise<TakenDown> {
    const removal = await tx.auditEvent.findFirst({
      where: { entityType, entityId, operation: 'DELETE' },
      orderBy: { occurredAt: 'desc' },
      select: { newValue: true },
    });
    return (removal?.newValue as TakenDown | null) ?? {};
  }
}
