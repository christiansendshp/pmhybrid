/**
 * What an enum value means to a person (Roadmap UX-03a): the API speaks in
 * SCREAMING_SNAKE codes, the screen speaks Spanish. One dictionary per kind of
 * value, one fallback for a code nobody has named yet, so a new operation on
 * the server shows up readable instead of as `SOMETHING_NEW`.
 */
export type LabelKind =
  | 'operation'
  | 'origin'
  | 'entity'
  | 'conflictKind'
  | 'resolution'
  | 'revisionSource'
  | 'documentKind'
  | 'roadmapTable'
  | 'apiKeyScope'
  | 'priority'
  | 'entryType'
  | 'ledgerState'
  | 'agentStageRole'
  | 'field'
  | 'syncTrigger';

const DICTIONARIES: Record<LabelKind, Record<string, string>> = {
  operation: {
    CREATE: 'Creación',
    UPDATE: 'Edición',
    DELETE: 'Eliminación',
    RESTORE: 'Restauración',
    STATUS_CHANGE: 'Cambio de estado',
    PROGRESS_CHANGE: 'Cambio de avance',
    ASSIGN: 'Asignación',
    REASSIGN: 'Reasignación',
    UNASSIGN: 'Desasignación',
    DEPENDENCY_ADD: 'Dependencia añadida',
    DEPENDENCY_REMOVE: 'Dependencia quitada',
    MEMBER_ADD: 'Miembro añadido',
    MEMBER_REMOVE: 'Miembro quitado',
    ROLE_ASSIGN: 'Rol asignado',
    ROLE_REVOKE: 'Rol retirado',
    ROLE_PERMISSIONS_UPDATE: 'Permisos del rol editados',
    API_KEY_CREATE: 'Clave de API creada',
    API_KEY_REVOKE: 'Clave de API revocada',
    PASSWORD_CHANGE: 'Contraseña cambiada',
    SYNC_RUN: 'Sincronización',
    WRITE_BACK: 'Escritura en el documento',
    WRITE_BACK_AGENTSLOG_ONLY: 'Escritura solo en el registro',
    WRITE_BACK_DEFERRED: 'Escritura aplazada',
    ROADMAP_FIELD_UPDATE: 'Campo actualizado desde el Roadmap',
    TITLE_NORMALIZE: 'Título normalizado',
    ROADMAP_TABLE_CHANGE: 'Cambio de tabla del Roadmap',
    COMPLETE_VIA_ROADMAP_REMOVAL: 'Completada al salir del Roadmap',
    CONFLICT_DETECTED: 'Conflicto detectado',
    CONFLICT_RESOLVED: 'Conflicto resuelto',
    AGENT_REGISTERED_FROM_LEDGER: 'Agente registrado desde el registro',
  },
  origin: {
    UI: 'Aplicación',
    API: 'API',
    ROADMAP: 'Roadmap',
    AGENTSLOG: 'Registro de agentes',
    SYNC: 'Sincronización',
    SYSTEM: 'Sistema',
  },
  entity: {
    Task: 'Tarea',
    Project: 'Proyecto',
    Phase: 'Fase',
    Epic: 'Épica',
    Template: 'Plantilla',
    Actor: 'Persona o agente',
    ActorRole: 'Rol asignado',
    Role: 'Rol',
    ProjectMember: 'Miembro',
    ApiKey: 'Clave de API',
    SyncRun: 'Sincronización',
    TaskComment: 'Comentario',
  },
  conflictKind: {
    ROADMAP_ROW_DISAPPEARED_NO_TERMINAL_LOG: 'Fila desaparecida del Roadmap',
    CONCURRENT_FIELD_EDIT: 'Edición simultánea',
    WRITE_BACK_COLLISION: 'Colisión al escribir en el documento',
    UNRECOGNIZED_STATUS: 'Estado no reconocido',
    QA_APPROVAL_REQUIRED: 'Aprobación de QA pendiente',
  },
  resolution: {
    KEEP_LOCAL: 'se conservó el valor de PM Hub',
    KEEP_EXTERNAL: 'se conservó el valor del documento',
    MANUAL_EDIT: 'se editó a mano',
    DISMISSED: 'se descartó',
    RESTORE_ROW: 'se restauró la fila en el Roadmap',
  },
  revisionSource: {
    SYNC: 'Sincronización',
    UI: 'Aplicación',
    API: 'API',
  },
  documentKind: {
    ROADMAP: 'Roadmap',
    AGENTSLOG: 'Registro de agentes',
    PRODUCT_DESCRIPTION: 'Descripción del producto',
    STACK_TECH: 'Stack técnico',
    FEATURES: 'Funcionalidades',
    AGENTS_RULES: 'Reglas para agentes',
  },
  apiKeyScope: {
    READ_ONLY: 'Solo lectura',
    READ_WRITE: 'Lectura y escritura',
  },
  roadmapTable: {
    ACTIVE: 'Trabajo activo',
    NEAR_TERM: 'Próximamente',
    BLOCKED: 'Bloqueada',
  },
  priority: {
    LOW: 'Baja',
    MEDIUM: 'Media',
    HIGH: 'Alta',
    CRITICAL: 'Crítica',
  },
  // The type a Roadmap entry gives itself (Roadmap GAP-35c); a project may add
  // its own, which the fallback shows as it is written.
  entryType: {
    VISION: 'Visión',
    PHASE: 'Fase',
    THEME: 'Tema',
    EPIC: 'Épica',
    FEATURE: 'Funcionalidad',
    TASK: 'Tarea',
    SUBTASK: 'Subtarea',
    GAP: 'Carencia',
    BUG: 'Error',
    IMPROVEMENT: 'Mejora',
    REFACTOR: 'Refactorización',
    SPIKE: 'Investigación',
    DECISION: 'Decisión',
    BLOCKER: 'Bloqueo',
    DEPENDENCY: 'Dependencia',
    TECH_DEBT: 'Deuda técnica',
    DOC: 'Documentación',
    TEST: 'Pruebas',
    SECURITY: 'Seguridad',
    UX: 'Experiencia de uso',
  },
  // The keys of an audit event's previous and new values (Roadmap BUG-30): a task's fields and
  // what a sync, a conflict, a member, a role or a write-back records about itself.
  field: {
    title: 'Título',
    description: 'Descripción',
    status: 'Estado',
    priority: 'Prioridad',
    progressPercent: 'Avance',
    acceptanceCriteria: 'Criterio de aceptación',
    startDate: 'Fecha de inicio',
    estimatedDate: 'Fecha estimada',
    dueDate: 'Fecha de vencimiento',
    assigneeActorId: 'Responsable',
    assignee: 'Responsable',
    phaseId: 'Fase',
    epicId: 'Épica',
    templateId: 'Plantilla',
    parentTaskId: 'Tarea superior',
    externalId: 'ID del Roadmap',
    roadmapTable: 'Tabla del Roadmap',
    blockedReason: 'Motivo del bloqueo',
    neededDecision: 'Decisión necesaria',
    rawOwner: 'Responsable en el documento',
    entryType: 'Tipo de entrada',
    originalTitle: 'Título del Roadmap',
    generatedDescription: 'Descripción generada',
    reviewerActorId: 'Revisor',
    blockedSince: 'Bloqueada desde',
    completedAt: 'Terminada el',
    deletedAt: 'Quitada el',
    sourceOrigin: 'Origen',
    importedFromLedger: 'Importada del registro',
    dependsOnTaskId: 'Depende de',
    rawExternalRef: 'Referencia externa',
    note: 'Nota',
    body: 'Texto',
    truncatedLocally: 'Recortado en PM Hub',
    // A sync run (SYNC_RUN) and its summary.
    trigger: 'Disparador',
    error: 'Error',
    documentsChanged: 'Documentos cambiados',
    tasksCreated: 'Tareas creadas',
    tasksUpdated: 'Tareas actualizadas',
    tableChanged: 'Cambios de tabla',
    completedViaRemoval: 'Completadas al salir del Roadmap',
    tasksRemoved: 'Tareas eliminadas al salir del Roadmap',
    tasksRestored: 'Tareas restauradas',
    removalCause: 'Causa de la eliminación',
    detachedSubtaskIds: 'Subtareas separadas',
    detachedTaskIds: 'Tareas separadas',
    detachedEpicIds: 'Épicas separadas',
    detachedTemplateIds: 'Plantillas separadas',
    structureRemoved: 'Fases y épicas eliminadas al salir del Roadmap',
    structureRestored: 'Fases y épicas restauradas',
    conflictsRaised: 'Conflictos detectados',
    conflictsClosed: 'Conflictos cerrados',
    structuralTasksRetired: 'Tareas de estructura retiradas',
    dependenciesLinked: 'Dependencias enlazadas',
    dependenciesRemoved: 'Dependencias quitadas',
    assigneesUpdated: 'Responsables actualizados',
    stagesDerived: 'Etapas tomadas del registro',
    structureSynced: 'Fases y épicas sincronizadas',
    placementsChanged: 'Ubicaciones cambiadas',
    entryErrors: 'Entradas ilegibles',
    id: 'ID',
    line: 'Línea',
    skippedCycles: 'Dependencias en círculo sin enlazar',
    // A conflict and its resolution.
    conflictId: 'Conflicto',
    kind: 'Tipo',
    strategy: 'Resolución',
    applied: 'Aplicado',
    automatic: 'Automática',
    reason: 'Motivo',
    // A write-back to the documents.
    deferred: 'Aplazado',
    fields: 'Campos',
    rowRemoved: 'Fila quitada',
    // Members, roles, the project and the people and agents.
    actorId: 'Persona o agente',
    displayName: 'Nombre',
    name: 'Nombre',
    entries: 'Entradas del registro',
    roleId: 'Rol',
    roleName: 'Rol',
    isActive: 'Activo',
    leadActorId: 'Responsable del proyecto',
    permissionKeys: 'Permisos',
    repoUrl: 'Repositorio',
    docsPath: 'Carpeta de documentos',
    syncIntervalMinutes: 'Intervalo de sincronización (min)',
    instantCloseMinutes: 'Cierre inmediato (min)',
    wipLimitDevelopment: 'Límite en desarrollo',
    wipLimitQa: 'Límite en QA',
    wipLimitAgent: 'Límite por agente',
    qaApprovalRequired: 'Revisor independiente exigido',
    ledgerQaHandoff: 'Entrega a QA en el registro',
    staleAfterHours: 'Sin actividad después de (h)',
    progressRollupStrategy: 'Cálculo del avance',
    email: 'Email',
    avatarUrl: 'Avatar',
    providerType: 'Proveedor',
    config: 'Configuración',
    model: 'Modelo',
    stageRole: 'Etapa',
    ledgerName: 'Nombre en el registro',
    aliases: 'Alias',
    provider: 'Proveedor',
    enabled: 'Activado',
    apiKeyRemoved: 'Clave de API quitada',
    temperature: 'Temperatura',
    timeoutMs: 'Tiempo máximo (ms)',
    maxTokens: 'Tokens máximos',
    order: 'Orden',
    ownerClaimedAt: 'Tomada por el responsable el',
    // An agent's API key.
    apiKeyId: 'Clave de API',
    apiKeyChanged: 'Clave de API cambiada',
    prefix: 'Prefijo',
    scope: 'Alcance',
    expiresAt: 'Vence el',
    revokedAt: 'Revocada el',
  },
  // How a sync run started (SYNC_RUN) and what a write-back wrote (WRITE_BACK, Roadmap BUG-30).
  syncTrigger: {
    MANUAL: 'Manual',
    SCHEDULED: 'Programada',
    WEBHOOK: 'Webhook de GitHub',
    CREATED: 'Tarea creada',
    STATUS_EN_DESARROLLO: 'Paso a EN DESARROLLO',
    STATUS_QA: 'Paso a QA',
    STATUS_TERMINADA: 'Paso a TERMINADA',
    LOCKED_REASSIGN: 'Reasignación en desarrollo',
    RESTORED: 'Fila restaurada',
    FIELD_EDIT: 'Edición de campos',
    DEPENDENCY_ADD: 'Dependencia añadida',
    REMOVED: 'Tarea quitada',
    CONFLICT_RESOLUTION: 'Resolución de un conflicto',
  },
  agentStageRole: {
    DEVELOPER: 'Desarrollo',
    QA: 'Revisión (QA)',
    BOTH: 'Desarrollo y revisión',
  },
  ledgerState: {
    IN_PROGRESS: 'En curso',
    PAUSE: 'En pausa',
    DONE: 'Hecha',
    CREATED: 'Creada',
    REASSIGNED: 'Reasignada',
    REMOVED: 'Eliminada',
  },
};

/** `SOME_CODE` or `someField` -> `Some code` / `Some field`: readable enough for a code nobody has named. */
function humanize(code: string): string {
  const spaced = code
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim()
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** The Spanish label of `value` in the given dictionary; empty values read as a dash. */
export function label(kind: LabelKind, value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  return DICTIONARIES[kind][value] ?? humanize(value);
}
