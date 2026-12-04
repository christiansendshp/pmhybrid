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

/** What a run removed and brought back, said only when there is something to say (Roadmap GAP-77). */
export function removalCounts(removed = 0, restored = 0): string {
  const part = (count: number, one: string, many: string) =>
    count > 0 ? `, ${count} ${count === 1 ? one : many}` : '';
  return part(removed, 'eliminada', 'eliminadas') + part(restored, 'restaurada', 'restauradas');
}

/** A run that needs a person: it failed, or it finished leaving conflicts or unreadable Roadmap entries. */
export function syncNeedsAttention(status: string): boolean {
  return status === 'FAILED' || status === 'PARTIAL';
}
