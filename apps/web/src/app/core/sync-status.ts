/** What a sync run's status means to a person (Roadmap UX-01): the raw enum is not something to read. */
const LABELS: Record<string, string> = {
  SUCCESS: 'correcta',
  PARTIAL: 'con avisos',
  FAILED: 'fallida',
  RUNNING: 'en curso',
};

export function syncStatusLabel(status: string): string {
  return LABELS[status] ?? status.toLowerCase();
}

/** What a run removed and brought back, said only when there is something to say (Roadmap GAP-77, GAP-78). */
export function removalCounts(summary: {
  tasksRemoved?: number;
  tasksRestored?: number;
  structureRemoved?: number;
  structureRestored?: number;
}): string {
  const part = (count: number | undefined, one: string, many: string) =>
    count ? `, ${count} ${count === 1 ? one : many}` : '';
  return (
    part(summary.tasksRemoved, 'eliminada', 'eliminadas') +
    part(summary.tasksRestored, 'restaurada', 'restauradas') +
    part(summary.structureRemoved, 'fase o épica eliminada', 'fases o épicas eliminadas') +
    part(summary.structureRestored, 'fase o épica restaurada', 'fases o épicas restauradas')
  );
}

/** A run that needs a person: it failed, or it finished leaving conflicts or unreadable Roadmap entries. */
export function syncNeedsAttention(status: string): boolean {
  return status === 'FAILED' || status === 'PARTIAL';
}
