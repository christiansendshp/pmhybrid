import { actorKindLabel } from './actor-kind.js';
import type { AuditEvent } from './audit.service.js';
import { label } from './labels.js';
import { syncStatusLabel } from './sync-status.js';
import { KANBAN_STATUSES, statusLabel } from './task-status-policy.js';
import type { TaskStatus } from './tasks.service.js';

export interface AuditFieldChange {
  /** The key the API recorded, as it is (sync's conflict check reads these keys; they are never renamed). */
  field: string;
  /** The key in Spanish (Roadmap BUG-30). */
  label: string;
  from: string;
  to: string;
}

/** The names of what an audit value refers to by id: people and agents, tasks, phases, epics, templates. */
export type AuditNames = ReadonlyMap<string, string>;

const NO_NAMES: AuditNames = new Map();

/** The keys whose value is the id of an actor, a task or a piece of the hierarchy. */
const ACTOR_ID_FIELDS = new Set(['assigneeActorId', 'reviewerActorId', 'leadActorId', 'actorId']);
const HIERARCHY_ID_FIELDS = new Set(['phaseId', 'epicId', 'templateId']);
const TASK_ID_FIELDS = new Set(['parentTaskId', 'dependsOnTaskId']);

/** An id that only repeats what a sibling key already names: left out when the sibling is there. */
const NAMED_BY: Record<string, string> = { actorId: 'displayName', roleId: 'roleName' };
/** Ids nobody reads: the operation of the event already says what it is about. */
const HIDDEN_FIELDS = new Set(['conflictId', 'apiKeyId']);

/**
 * One entry per touched field — newValue's keys first, then keys that only
 * exist in previousValue — for rendering "valor anterior → valor nuevo"
 * (brief §25), in Spanish and with names where the API stored ids.
 */
export function describeAuditChanges(
  event: Pick<AuditEvent, 'previousValue' | 'newValue'>,
  names: AuditNames = NO_NAMES,
): AuditFieldChange[] {
  const previous = event.previousValue ?? {};
  const next = event.newValue ?? {};
  const fields = [...new Set([...Object.keys(next), ...Object.keys(previous)])].filter(
    (field) =>
      !HIDDEN_FIELDS.has(field) &&
      !(NAMED_BY[field] && (NAMED_BY[field] in next || NAMED_BY[field] in previous)),
  );
  return fields.map((field) => ({
    field,
    label: label('field', field),
    from: formatAuditValue(previous[field], field, names),
    to: formatAuditValue(next[field], field, names),
  }));
}

/** What the events of a page refer to by id that has no name yet: whether the hierarchy or the tasks are worth reading. */
export function unnamedReferences(
  events: readonly Pick<AuditEvent, 'previousValue' | 'newValue'>[],
  names: AuditNames,
): { hierarchy: boolean; tasks: boolean } {
  const found = { hierarchy: false, tasks: false };
  for (const event of events) {
    for (const values of [event.previousValue, event.newValue]) {
      for (const [field, value] of Object.entries(values ?? {})) {
        if (typeof value !== 'string' || names.has(value)) {
          continue;
        }
        found.hierarchy ||= HIERARCHY_ID_FIELDS.has(field);
        found.tasks ||= TASK_ID_FIELDS.has(field);
      }
    }
  }
  return found;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A value whose key says what kind of code it is, in words. */
function codeLabel(field: string | undefined, value: string): string | null {
  switch (field) {
    case 'status':
      if ((KANBAN_STATUSES as string[]).includes(value)) {
        return statusLabel(value as TaskStatus);
      }
      return ['SUCCESS', 'PARTIAL', 'FAILED', 'RUNNING'].includes(value)
        ? capitalize(syncStatusLabel(value))
        : null;
    case 'trigger':
      return label('syncTrigger', value);
    case 'strategy':
      return capitalize(label('resolution', value));
    case 'kind':
      return value === 'HUMAN' || value === 'AI_AGENT'
        ? actorKindLabel(value)
        : label('conflictKind', value);
    case 'roadmapTable':
      return label('roadmapTable', value);
    case 'priority':
      return label('priority', value);
    case 'sourceOrigin':
      return label('origin', value);
    case 'entryType':
      return label('entryType', value);
    case 'scope':
      return label('apiKeyScope', value);
    case 'stageRole':
      return label('agentStageRole', value);
    case 'fields':
    case 'deferred':
      return label('field', value);
    default:
      return null;
  }
}

function isIdField(field: string | undefined): boolean {
  return (
    field !== undefined &&
    (ACTOR_ID_FIELDS.has(field) || HIERARCHY_ID_FIELDS.has(field) || TASK_ID_FIELDS.has(field))
  );
}

/**
 * One audit value as a person reads it: a dash for nothing, Sí/No, a name for
 * an id (the start of the id when the name is not known, never the whole
 * uuid), a code in words, a list joined, an object as its own "campo: valor".
 */
export function formatAuditValue(
  value: unknown,
  field?: string,
  names: AuditNames = NO_NAMES,
): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value ? 'Sí' : 'No';
  }
  if (Array.isArray(value)) {
    return value.length === 0
      ? '—'
      : value.map((item) => formatAuditValue(item, field, names)).join(', ');
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    // A dependency left unlinked by a sync: "A → B".
    if (entries.length === 2 && 'from' in value && 'to' in value) {
      const { from, to } = value as { from: unknown; to: unknown };
      return `${String(from)} → ${String(to)}`;
    }
    return entries
      .map(([key, inner]) => `${label('field', key)}: ${formatAuditValue(inner, key, names)}`)
      .join(', ');
  }
  const text = String(value);
  if (isIdField(field)) {
    return names.get(text) ?? `${text.slice(0, 8)}…`;
  }
  return codeLabel(field, text) ?? text;
}
