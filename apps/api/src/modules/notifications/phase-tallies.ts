import type { PrismaClient } from '@prisma/client';
import { COUNTS_TOWARDS_PROGRESS } from '../tasks/work-cards.util.js';
import {
  isComplete,
  tallyPhases,
  type PhaseTally,
} from './phase-completion.util.js';

/** How much work each phase of a project has, and how much of it is open. Free of Nest, so the seed reads it too. */
export async function readPhaseTallies(
  prisma: Pick<PrismaClient, 'task'>,
  projectId: string,
): Promise<Map<string, PhaseTally>> {
  const groups = await prisma.task.groupBy({
    by: ['phaseId', 'status'],
    where: {
      projectId,
      phaseId: { not: null },
      ...COUNTS_TOWARDS_PROGRESS,
    },
    _count: { _all: true },
  });
  return tallyPhases(
    groups.map((group) => ({
      phaseId: group.phaseId,
      status: group.status,
      count: group._count._all,
    })),
  );
}

/**
 * Marks the phases that are finished now as already announced, without telling anyone: for data that arrives with
 * its history behind it, such as the demo seed (Roadmap GAP-64). The migration that added the marker did the same.
 */
export async function markFinishedPhasesAnnounced(
  prisma: Pick<PrismaClient, 'task' | 'phase'>,
  projectId: string,
  at: Date,
): Promise<void> {
  const tallies = await readPhaseTallies(prisma, projectId);
  const finished = [...tallies]
    .filter(([, tally]) => isComplete(tally))
    .map(([phaseId]) => phaseId);
  await prisma.phase.updateMany({
    where: { id: { in: finished }, completionNotifiedAt: null },
    data: { completionNotifiedAt: at },
  });
}
