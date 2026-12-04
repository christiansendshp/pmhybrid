import { label } from './labels.js';
import { statusLabel } from './task-status-policy.js';

/**
 * What each permission lets a person do, as a sentence ends: "Tu rol no permite <esto>".
 * The keys are the ones of packages/shared-types PERMISSIONS (docs/permissions.md).
 */
const PERMISSION_ACTIONS: Record<string, string> = {
  'task.assign': 'asignar tareas',
  'task.status.transition': 'mover tareas entre estados',
  'task.qa.approve': 'aprobar una tarea en QA',
  'task.qa.reject': 'devolver una tarea de QA a desarrollo',
  'task.reopen': 'reabrir una tarea terminada',
  'task.reassign.locked': 'reasignar una tarea en desarrollo',
  'task.delete': 'quitar tareas',
  'task.write': 'crear y editar tareas',
  'conflict.resolve': 'resolver conflictos',
  'project.update': 'cambiar la configuración del proyecto',
  'project.members.manage': 'gestionar los miembros del proyecto',
  'project.roles.manage': 'asignar roles en el proyecto',
  'actors.manage': 'gestionar personas y agentes',
  'roles.manage': 'editar los roles',
  'settings.manage': 'cambiar la configuración de la instancia',
};

/** "Tu rol no permite reabrir una tarea terminada (falta el permiso task.reopen)." */
export function missingPermissionText(key: string): string {
  const action = PERMISSION_ACTIONS[key];
  return action
    ? `Tu rol no permite ${action} (falta el permiso ${key}).`
    : `Tu rol no tiene el permiso ${key}.`;
}

/**
 * The API's own messages, word for word, in Spanish. The API speaks English on
 * purpose (its clients include agents, and its e2e tests read the messages), so
 * the screen translates what it shows (Roadmap BUG-22). Keep in step with the
 * literal messages of `apps/api/src` exceptions.
 */
const EXACT: Record<string, string> = {
  // Tasks: moves, assignment, review.
  'A note can only go with the move to QA or the answer to it':
    'Una nota solo puede acompañar el paso a QA o la respuesta a él.',
  'A reviewer can only be asked for with the move to QA':
    'Solo se puede pedir un revisor al pasar la tarea a QA.',
  'Assignee is inactive': 'Esa persona o agente está desactivado: no se le pueden asignar tareas.',
  'Assignee must be a project member': 'El responsable tiene que ser miembro del proyecto.',
  'Assignee must be an active member of the project':
    'El responsable tiene que ser un miembro activo del proyecto.',
  'The reviewer is inactive': 'El revisor está desactivado.',
  'The reviewer must be a project member': 'El revisor tiene que ser miembro del proyecto.',
  'The reviewer must be able to approve QA in this project':
    'El revisor tiene que poder aprobar QA en este proyecto.',
  'The reviewer must not be the person who developed the task':
    'El revisor no puede ser quien desarrolló la tarea.',
  'This project requires a reviewer to move a task to QA':
    'Este proyecto exige un revisor para pasar una tarea a QA.',
  'Only the assignee can hand a task over to review':
    'Solo el responsable puede pasar la tarea a revisión.',
  'The task changed while this action was being processed; reload it and try again':
    'La tarea cambió mientras se procesaba esta acción: volver a cargarla y probar de nuevo.',
  // Tasks: hierarchy, dependencies, fields.
  'A task cannot be its own parent': 'Una tarea no puede ser su propia tarea superior.',
  'A task cannot depend on itself': 'Una tarea no puede depender de sí misma.',
  'This dependency would create a cycle':
    'Esa dependencia cerraría un ciclo: las tareas quedarían esperándose entre sí.',
  'The task already depends on that': 'La tarea ya depende de esa.',
  'Remove or move its subtasks first': 'Primero hay que quitar o mover sus subtareas.',
  'dueDate cannot be before startDate':
    'La fecha de vencimiento no puede ser anterior a la de inicio.',
  'estimatedDate cannot be before startDate':
    'La fecha estimada no puede ser anterior a la de inicio.',
  'epicId belongs to a different phase': 'La épica elegida pertenece a otra fase.',
  'epicId does not belong to this project': 'La épica elegida no es de este proyecto.',
  'templateId belongs to a different epic': 'La plantilla elegida pertenece a otra épica.',
  'templateId does not belong to this project': 'La plantilla elegida no es de este proyecto.',
  'parentTaskId does not belong to this project':
    'La tarea superior elegida no es de este proyecto.',
  'parentTaskId would create a cycle': 'Esa tarea superior cerraría un ciclo en la jerarquía.',
  'phaseId does not belong to this project': 'La fase elegida no es de este proyecto.',
  'progressPercent is derived from subtasks once a task has them':
    'El avance de una tarea con subtareas se calcula a partir de ellas.',
  'This Idempotency-Key was already used for a different request':
    'Esta solicitud ya se usó para otra distinta: volver a abrir el formulario.',
  'Idempotency-Key must be 1 to 128 printable characters with no spaces':
    'La solicitud no es válida: volver a abrir el formulario.',
  // Conflicts.
  'Conflict already resolved': 'El conflicto ya estaba resuelto.',
  'Only a task removed because its row left the Roadmap can have it restored':
    'Solo se puede restaurar la fila de una tarea eliminada porque su fila salió del Roadmap.',
  "The document's status is not one PM Hub knows; choose a status (MANUAL_EDIT) or dismiss the conflict":
    'El estado del documento no es uno que PM Hub conozca: elegir un estado a mano o descartar el conflicto.',
  'manualValue is required for MANUAL_EDIT': 'Para editar a mano hace falta un valor.',
  'manualValue must include at least one field':
    'La edición a mano tiene que incluir al menos un campo.',
  'title must be a non-blank string': 'El título no puede quedar vacío.',
  'progressPercent must be a whole number from 0 to 100, or null':
    'El avance tiene que ser un número entero de 0 a 100.',
  // Projects, members and roles.
  'Inactive actors cannot join a project':
    'Una persona o un agente desactivado no puede sumarse a un proyecto.',
  'Lead is inactive': 'El responsable elegido está desactivado.',
  'Lead must be a project member': 'El responsable del proyecto tiene que ser miembro.',
  'No such actor': 'Esa persona o agente no existe.',
  'No such role': 'Ese rol no existe.',
  'No such role assignment on this project': 'Ese rol no está asignado en este proyecto.',
  'Only project-scoped roles can be granted within a project':
    'Dentro de un proyecto solo se pueden asignar roles de proyecto.',
  'This change would leave no actor able to manage roles; refused':
    'No se guardó: con este cambio nadie podría gestionar los roles (roles.manage).',
  'Not a member of this project': 'No es miembro de este proyecto.',
  'Project membership required': 'Hace falta ser miembro del proyecto.',
  'docsPath is not available': 'Esa carpeta de documentos no está disponible.',
  'docsPath contains a forbidden segment':
    'La ruta de la carpeta de documentos no es válida (no puede contener "..").',
  'Path is outside the allowed roots for project documents':
    'Esa carpeta está fuera de las permitidas para los documentos de proyectos.',
  'The filesystem browser is only available when GIT_PROVIDER_TYPE=local':
    'El explorador de carpetas solo está disponible con el proveedor local.',
  // People, agents and the account.
  'You cannot deactivate yourself': 'No se puede desactivar la propia cuenta.',
  'Email already in use': 'Ese email ya está en uso.',
  'That ledger name or alias is already used by another agent':
    'Ese nombre de registro o alias ya lo usa otro agente.',
  'Two agents already answer to this name: change their names first':
    'Dos agentes ya responden a este nombre: primero hay que cambiarles el nombre.',
  'No such name is waiting to be registered in this project':
    'Ese nombre ya no espera ser registrado en este proyecto.',
  'The current password is incorrect': 'La contraseña actual no es correcta.',
  'The new password must be different from the current one':
    'La contraseña nueva tiene que ser distinta de la actual.',
  'This account has no password to change': 'Esta cuenta no tiene contraseña para cambiar.',
  'This API key is read-only': 'Esta clave de API es de solo lectura.',
  'An API key is required to enable the LLM': 'Para activar el LLM hace falta una clave de API.',
  'Invalid credentials': 'Email o contraseña inválidos.',
  'Actor not found or inactive': 'La cuenta no existe o está desactivada.',
  'Invalid or expired refresh token': 'La sesión venció: volver a iniciar sesión.',
  // Not found.
  'Project not found': 'El proyecto no existe.',
  'Task not found': 'La tarea no existe.',
  'Conflict not found': 'El conflicto no existe.',
  'Dependency not found': 'La dependencia no existe.',
  'Phase not found': 'La fase no existe.',
  'Epic not found': 'La épica no existe.',
  'Template not found': 'La plantilla no existe.',
  'User not found': 'La persona no existe.',
  'Agent not found': 'El agente no existe.',
  'API key not found': 'La clave de API no existe.',
  'No such notification': 'La notificación no existe.',
  'Revision not found': 'La versión del documento no existe.',
  'cursor is not one this list gave': 'Esa página ya no está en la lista: volver a cargarla.',
  // What the framework answers by itself, with no message of the app's own.
  'Internal server error': 'Error interno del servidor: no se pudo completar.',
  'Forbidden resource': 'Tu rol no permite esta acción.',
  Unauthorized: 'La sesión no es válida: volver a iniciar sesión.',
  'ThrottlerException: Too Many Requests':
    'Demasiadas solicitudes seguidas: esperar un momento y volver a intentar.',
};

/** Why a ledger name, an alias or a name to register was refused (agent-identity.util.ts identifierProblem). */
const IDENTIFIER_PROBLEMS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^is empty$/, () => 'está vacío'],
  [/^is longer than (\d+) characters$/, (m) => `tiene más de ${m[1]} caracteres`],
  [
    /^holds a "\|", a line break or a control character$/,
    () => 'tiene un "|", un salto de línea o un carácter de control',
  ],
  [
    /^looks like a credential: .*$/,
    () =>
      'parece una credencial: los nombres se guardan como texto, los secretos van en variables de entorno',
  ],
];

function identifierProblem(problem: string): string | null {
  for (const [pattern, say] of IDENTIFIER_PROBLEMS) {
    const match = problem.match(pattern);
    if (match) {
      return say(match);
    }
  }
  return null;
}

/** The messages that carry a value: a permission, a status, a field, a path. */
const PATTERNS: [RegExp, (m: RegExpMatchArray) => string | null][] = [
  [/^Missing permission: (\S+)$/, (m) => missingPermissionText(m[1])],
  [
    /^Cannot transition from (\w+) to (\w+)$/,
    (m) => `No se puede pasar una tarea de ${statusLabel(m[1])} a ${statusLabel(m[2])}.`,
  ],
  [
    /^'(\w+)' cannot be manually edited$/,
    (m) => `${label('field', m[1])} no se puede editar a mano.`,
  ],
  [
    /^'(\w+)' is not a field this conflict contests$/,
    (m) => `${label('field', m[1])} no está en disputa en este conflicto.`,
  ],
  [
    /^Agent config must not contain credentials \((.+)\); keep secrets in environment variables$/,
    (m) =>
      `La configuración del agente no puede guardar credenciales (${m[1]}): los secretos van en variables de entorno.`,
  ],
  [
    /^Global-only permission key\(s\) cannot be granted to a project-scoped role: (.+)$/,
    (m) => `Un rol de proyecto no puede tener permisos globales: ${m[1]}.`,
  ],
  [/^Unknown permission key\(s\): (.+)$/, (m) => `Permisos desconocidos: ${m[1]}.`],
  [/^Cannot read the directory: (.+)$/, (m) => `No se pudo leer la carpeta: ${m[1]}`],
  [/^Directory not found: (.+)$/, (m) => `La carpeta no existe: ${m[1]}`],
  [/^Not a directory: (.+)$/, (m) => `No es una carpeta: ${m[1]}`],
  [
    /^(.+) not found under this project's docsPath$/,
    (m) => `${m[1]} no está en la carpeta de documentos del proyecto.`,
  ],
  [/^Unknown document kind: (.+)$/, (m) => `Tipo de documento desconocido: ${m[1]}`],
  [/^ledgerName (.+)$/, (m) => withProblem('El nombre en el registro', m[1])],
  [/^alias number (\d+) (.+)$/, (m) => withProblem(`El alias número ${m[1]}`, m[2])],
  [/^The name (.+)$/, (m) => withProblem('El nombre', m[1])],
  // A sync that could not read or write the documents (sync-failure.util.ts).
  [
    /^Could not read Roadmap\.md or Agentslog\.md from the project's docs folder \((\w+)\)/,
    (m) =>
      `No se pudo leer Roadmap.md o Agentslog.md de la carpeta de documentos del proyecto (${m[1]}): revisar que la carpeta exista y los tenga.`,
  ],
  [
    /^Not saved: the project's docs folder could not be read or written \((\w+)\)/,
    (m) =>
      `No se guardó: no se pudo leer o escribir la carpeta de documentos del proyecto (${m[1]}); revisar que exista y se pueda escribir. No se cambió nada.`,
  ],
  // A document the parser could not read: its own detail stays as the parser wrote it.
  [/^Not saved: (.+)$/s, (m) => `No se guardó: ${m[1]}`],
];

function withProblem(subject: string, problem: string): string | null {
  const said = identifierProblem(problem);
  return said ? `${subject} ${said}.` : null;
}

/**
 * The API's message in Spanish, or the message itself when it is not one of
 * the API's known sentences (a document's own parse error, a field rule from
 * the request validation): an untranslated reason is still better than none.
 */
export function translateApiMessage(message: string): string {
  const exact = EXACT[message];
  if (exact) {
    return exact;
  }
  for (const [pattern, say] of PATTERNS) {
    const match = message.match(pattern);
    if (match) {
      const said = say(match);
      if (said) {
        return said;
      }
    }
  }
  return message;
}
