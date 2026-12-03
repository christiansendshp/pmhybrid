import type { Task } from '@prisma/client';
import type { ParsedRoadmapRow } from '../roadmap/roadmap-parser.service.js';
import { rowStatusDiffers } from '../roadmap/status-vocabulary.util.js';
import { sourceTitleOf } from '../title-normalization/title-state.util.js';

/**
 * For each field sync reconciles, whether the row and the task hold the same value; undefined when the
 * row does not carry the field, which says nothing either way.
 */
export function rowAgreement(
  row: ParsedRoadmapRow,
  task: Task,
): Record<string, boolean | undefined> {
  return {
    status: row.statusMapped ? !rowStatusDiffers(row, task.status) : undefined,
    // Against what the document held when the title was normalized, not the
    // normalized title (Roadmap GAP-39d).
    title:
      row.outcome !== undefined
        ? row.outcome === sourceTitleOf(task)
        : undefined,
    acceptanceCriteria:
      row.acceptanceCheck !== undefined
        ? row.acceptanceCheck === task.acceptanceCriteria
        : undefined,
    rawOwner:
      row.rawOwner !== undefined ? row.rawOwner === task.rawOwner : undefined,
    priority:
      row.priority !== undefined ? row.priority === task.priority : undefined,
    progressPercent:
      row.progress !== undefined
        ? row.progress === task.progressPercent
        : undefined,
  };
}
