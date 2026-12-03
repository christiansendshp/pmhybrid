import { NON_WORK_ENTRY_TYPES } from '../roadmap/roadmap-attributes.util.js';

/**
 * The tasks that count towards progress: alive, and work to be done. A card
 * for a decision, an obstacle or a level above the tasks stays on the board but
 * is not a share of the project (Roadmap GAP-35c). Written as an OR because
 * `notIn` alone drops the tasks with no entry type, which is most of them.
 */
export const COUNTS_TOWARDS_PROGRESS = {
  deletedAt: null,
  OR: [
    { entryType: null },
    { entryType: { notIn: [...NON_WORK_ENTRY_TYPES] } },
  ],
};
