# Mapa funcional de PM Hub para la suite E2E de UI

Roadmap TEST-02a. Qué ve y qué puede hacer cada rol en cada pantalla, la máquina de estados del Kanban
con el permiso de cada paso, y lo que no está claro. Construido leyendo el código el 2026-11-20:
`apps/web/src/app/**` (rutas, guards, plantillas y la lógica que muestra u oculta cada control),
`apps/api/src/bootstrap/access-catalog.ts`, `apps/api/src/modules/tasks/task-status-policy.ts`,
`docs/permissions.md`, `docs/synchronization.md` y `docs/board-views.md`.

Convención: **[UI]** el control se oculta en el cliente sin el permiso; **[API]** el control se muestra
a todos y solo la API lo rechaza (responde 403 con un mensaje en inglés); **[libre]** no lo controla nadie.

## 1. Roles y permisos (valores sembrados)

| Permiso                                                    | OWNER | PROJECT_ADMIN | PROJECT_MANAGER | DEVELOPER | QA  | VIEWER | AI_AGENT |
| ---------------------------------------------------------- | ----- | ------------- | --------------- | --------- | --- | ------ | -------- |
| `task.write` (crear/editar tarea, dependencias)            | ✓     | ✓             | ✓               | ✓         | ✓   | —      | ✓        |
| `task.assign` (asignar/desasignar fuera de EN_DESARROLLO)  | ✓     | ✓             | ✓               | ✓         | —   | —      | ✓        |
| `task.status.transition` (movimientos ordinarios)          | ✓     | ✓             | ✓               | ✓         | —   | —      | ✓        |
| `task.qa.approve` (QA → TERMINADA)                         | ✓     | ✓             | ✓               | —         | ✓   | —      | —        |
| `task.qa.reject` (QA → EN_DESARROLLO)                      | ✓     | ✓             | ✓               | —         | ✓   | —      | —        |
| `task.reopen` (TERMINADA → EN_DESARROLLO / QA)             | ✓     | ✓             | ✓               | —         | —   | —      | —        |
| `task.reassign.locked` (reasignar en EN_DESARROLLO)        | ✓     | ✓             | ✓               | —         | —   | —      | —        |
| `task.delete` (quitar tarea, borrado lógico)               | ✓     | ✓             | ✓               | —         | —   | —      | —        |
| `conflict.resolve`                                         | ✓     | ✓             | ✓               | —         | —   | —      | —        |
| `project.update` (configuración del proyecto)              | ✓     | ✓             | —               | —         | —   | —      | —        |
| `project.members.manage` (agregar miembros)                | ✓     | ✓             | ✓               | —         | —   | —      | —        |
| `project.roles.manage` (asignar/revocar roles de proyecto) | ✓     | ✓             | —               | —         | —   | —      | —        |

Rol global **ADMIN**: `actors.manage` (Equipo), `roles.manage` (Roles), `settings.manage` (Configuración).
Un rol de proyecto nunca lleva permisos globales. Comentar está abierto a cualquier miembro (también
VIEWER), desde el detalle de la tarea.

Personas de la suite (`apps/web/e2e/personas/personas.ts`): `admin` = Demo Human (ADMIN global y OWNER
de los tres proyectos); `pm`, `dev`, `qa`, `viewer` con ese rol en Website Relaunch y Mobile App;
`outsider` DEVELOPER solo en Mobile App.

## 2. Pantallas globales

| Pantalla (ruta)                | Quién entra                                            | Acciones y quién las ve                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Iniciar sesión (`/login`)      | todos (sin guard, también con sesión abierta)          | Email + Contraseña (mín. 8) → `Iniciar sesión`; error único `Email o contraseña inválidos.`                                                                                                                                                                                                                                                                                                                                      |
| Shell                          | con sesión                                             | nav `Panel`, `Mis proyectos`, `Carga de trabajo`, `Equipo`, `Roles` (todos); `Configuración` solo con `settings.manage` [UI]; campana `Notificaciones` con contador y panel; `Cerrar sesión` (solo cliente)                                                                                                                                                                                                                      |
| Panel (`/dashboard`)           | todos                                                  | solo lectura: Resumen (proyectos activos, tareas totales, avance global, conteo por estado y bloqueadas), Actividad reciente, "Desde tu última visita" con `Marcar como visto`                                                                                                                                                                                                                                                   |
| Mis proyectos (`/projects`)    | todos (lista solo los proyectos de los que es miembro) | `Nuevo proyecto` → formulario en línea: Nombre, Ruta de documentos + `Explorar…`, Descripción, URL del repositorio, Cálculo de progreso → `Crear proyecto` [libre: cualquiera puede crear y queda OWNER]. **No hay campo de líder** (A-01)                                                                                                                                                                                       |
| Carga de trabajo (`/workload`) | todos                                                  | filtros Proyecto, Personas o agentes, Actor, Estado, Fase, Épica, `Limpiar filtros`; filas "Sin tareas asignadas" para actores ociosos                                                                                                                                                                                                                                                                                           |
| Equipo (`/team`)               | todos (lectura)                                        | con `actors.manage` [UI]: `Agregar persona` (Nombre, Email, Contraseña inicial), `Agregar agente` (Nombre, Proveedor, Nombre en el registro, Alias, Modelo, Rol DEVELOPER/QA/BOTH, Configuración), `Editar`, `Desactivar`/`Activar` (sin confirmación; no en la propia fila de persona), claves de API (`Generar nueva clave`, `Revocar`). Para todos: `Buscar`, `Mostrar inactivos (n)` (solo si hay inactivos), `Copiar tabla` |
| Roles (`/roles`)               | todos (lectura)                                        | con `roles.manage` [UI]: `Editar` → una casilla por permiso → `Guardar`; la API impide dejar a nadie con `roles.manage`                                                                                                                                                                                                                                                                                                          |
| Configuración (`/settings`)    | solo `settings.manage` (guard: si no, vuelve al Panel) | proveedor/modelo/clave de la IA de títulos (fuera del alcance de la suite: no se toca la clave)                                                                                                                                                                                                                                                                                                                                  |

## 3. Pantallas de proyecto (`/projects/:id/...`)

Resolver `projectResolver` (reemplazó al guard `projectMemberGuard`, Roadmap GAP-57): quien no es miembro vuelve a
`/projects` (no ve el proyecto).

**Header (todas las pestañas).** h1 con el nombre, `Responsable: …`, línea de sincronización y
`Sincronizar ahora` (con `task.write`, ADR-032), avisos de sincronización (`.sync-entry-errors`: entradas
ilegibles del Roadmap, dependencias en círculo, falla), región `Miembros`: con `project.members.manage`
[UI] `Agregar miembro` (+ rol, si además tiene `project.roles.manage`); con `project.roles.manage` [UI]
`Asignar` rol y `Revocar <ROL>`; con `project.members.manage` [UI] `Quitar` en cada miembro menos uno mismo, con
confirmación en la propia tarjeta (ADR-036). Pestañas: Kanban,
Progreso, Seguimiento, Riesgos, Informe, Documentos, Conflictos, Auditoría, Configuración (sin control de
permisos). Las vistas Lista, En revisión, Por agente, Esperando, Dependencias y Línea de tiempo están en
`Vistas del tablero`, dentro de Kanban.

| Pantalla                                                        | Lectura            | Acciones por rol                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kanban (tablero)                                                | todos los miembros | `Nueva tarea` con `task.write` [UI] (PM, DEV, QA, OWNER; no VIEWER). Arrastrar tarjetas [API]: cualquiera puede arrastrar; destinos solo EN DESARROLLO, QA, TERMINADA según la política; drop ilegal: la tarjeta vuelve **sin mensaje** (A-06). WIP: `n/límite excedido` en el título de la columna y aviso tras soltar                                                                                  |
| Lista / Por agente / Esperando / Dependencias / Línea de tiempo | todos              | solo lectura (+ `Nueva tarea` [UI]); Por agente: `Registrar como agente` con `project.members.manage` y `actors.manage` [UI]                                                                                                                                                                                                                                                                             |
| En revisión                                                     | todos              | `Aprobar` con `task.qa.approve` [UI]; `Rechazar` con `task.qa.reject` [UI], motivo obligatorio, deja comentario `Rechazada en revisión: …`                                                                                                                                                                                                                                                               |
| Detalle de tarea                                                | todos              | `Comentarios` y `Comentar` para cualquier miembro; `Editar tarea`, `Agregar subtarea`, dependencias (`Añadir dependencia de` + `Agregar dependencia`, `Quitar la dependencia de …`) con `task.write` [UI]; `Quitar tarea` con `task.delete` [UI] (deshabilitado si tiene subtareas). **Transición (botones por estado), revisor, nota y `Asignar a` + `Asignar` sin control en el cliente** [API] (A-04) |
| Progreso                                                        | todos              | solo lectura (barras `Progreso de <nombre>`, conteos por estado)                                                                                                                                                                                                                                                                                                                                         |
| Seguimiento, Riesgos, Informe                                   | todos              | solo lectura; Informe: `Copiar Markdown`, `Descargar .md`, `Imprimir…` [libre]                                                                                                                                                                                                                                                                                                                           |
| Documentos                                                      | todos              | `Documento`, `Documental`/`Estructurada`, `Buscar en este documento…` (resaltado `<mark>`, conteo), nav `Secciones`; importar trabajo sin tarea con `task.write` [UI]                                                                                                                                                                                                                                    |
| Conflictos                                                      | todos              | con `conflict.resolve` [UI]: `Conservar versión de la app`, `Conservar versión del documento` (en fila desaparecida = **cerrar como TERMINADA**, A-08), `Editar manualmente`, `Descartar`. Sin el permiso: `Solo quien tenga permiso para resolver conflictos puede elegir una resolución.`                                                                                                              |
| Auditoría                                                       | todos              | filtros por origen y entidad; tabla Cuándo/Actor/Origen/Operación/Entidad/Cambios                                                                                                                                                                                                                                                                                                                        |
| Configuración                                                   | todos              | con `project.update` [UI] (OWNER/PROJECT_ADMIN): formulario editable (límites WIP, revisor independiente para QA, cierre inmediato, cálculo de progreso, responsable, ruta); sin él: formulario deshabilitado y `Puedes leer esta configuración; para cambiarla necesitas permiso para editar el proyecto.`                                                                                              |

### Lo que cada rol puede hacer, resumido

| Rol                              | Ve                 | Puede                                                                                                                                 | No ve / no puede                                                                                                                   |
| -------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| ADMIN (Demo Human, además OWNER) | todo               | todo, más Equipo, Roles y Configuración global                                                                                        | desactivarse a sí mismo                                                                                                            |
| PROJECT_MANAGER                  | sus proyectos      | crear/editar, asignar, mover, aprobar/rechazar QA, reabrir, reasignar bloqueada, quitar tareas, resolver conflictos, agregar miembros | configuración del proyecto (solo lectura), asignar roles, Equipo/Roles en escritura                                                |
| DEVELOPER                        | sus proyectos      | crear/editar, asignar, ASIGNADA→EN DESARROLLO→QA                                                                                      | `Aprobar`/`Rechazar` ocultos; reabrir, reasignar bloqueada y quitar: la API lo rechaza (los botones de transición sí se ven, A-04) |
| QA                               | sus proyectos      | crear/editar, aprobar y rechazar desde En revisión o el detalle                                                                       | mover a EN DESARROLLO desde ASIGNADA y asignar (API)                                                                               |
| VIEWER                           | sus proyectos      | leer todo, arrastrar sin efecto (A-06)                                                                                                | `Sincronizar ahora`, `Nueva tarea`, Aprobar/Rechazar, editar, dependencias, quitar, resolver conflictos                            |
| Miembro de otro proyecto         | solo sus proyectos | —                                                                                                                                     | el proyecto ajeno no figura en Mis proyectos y su URL redirige a `/projects`                                                       |

## 4. Máquina de estados del Kanban

Fuente: `apps/api/src/modules/tasks/task-status-policy.ts` (la del servidor manda) y su espejo
`apps/web/src/app/core/task-status-policy.ts`.

| Desde          | Hacia         | Permiso                  | Arrastrable                       | Por defecto lo tienen                         |
| -------------- | ------------- | ------------------------ | --------------------------------- | --------------------------------------------- |
| PENDIENTE      | ASIGNADA      | `task.assign`            | no (se asigna en el detalle)      | OWNER, PROJECT_ADMIN, PM, DEVELOPER, AI_AGENT |
| ASIGNADA       | PENDIENTE     | `task.assign`            | no                                | ídem                                          |
| ASIGNADA       | EN_DESARROLLO | `task.status.transition` | sí                                | ídem                                          |
| EN_DESARROLLO  | QA            | `task.status.transition` | sí                                | ídem                                          |
| EN_DESARROLLO  | ASIGNADA      | `task.status.transition` | no                                | ídem                                          |
| QA             | TERMINADA     | `task.qa.approve`        | sí                                | OWNER, PROJECT_ADMIN, PM, QA                  |
| QA             | EN_DESARROLLO | `task.qa.reject`         | sí (abre "Devolver a desarrollo") | ídem                                          |
| TERMINADA      | EN_DESARROLLO | `task.reopen`            | sí                                | OWNER, PROJECT_ADMIN, PM                      |
| TERMINADA      | QA            | `task.reopen`            | sí                                | ídem                                          |
| cualquier otra | —             | ilegal                   | no                                | nadie                                         |

Reglas que acompañan:

- **Asignado bloqueado (BR-001):** con la tarea en EN_DESARROLLO, cambiar el asignado pide
  `task.reassign.locked` (OWNER, PROJECT_ADMIN, PM) y queda auditado; la tarjeta y el detalle muestran
  `Asignación fija`.
- **Aprobación QA requerida (BR-013, por proyecto, apagada por defecto):** pasar a QA exige un revisor con
  `task.qa.approve` que no sea el asignado. El tablero lo pide antes de mandar el cambio (A-09, BUG-23, ADR-033).
- **Límites WIP** (desarrollo, QA, por agente): avisan, no impiden mover.
- **Dependencias abiertas:** marcan la tarjeta como bloqueada (`Depende de n · m abierta(s)`), no impiden
  moverla.
- **Asignar una tarea PENDIENTE** la pasa a ASIGNADA.

## 5. Sincronización (lo que la suite ejercita)

`Sincronizar ahora` (header) corre la misma sincronización que el programador (apagado en la suite).
Editar en la UI título, criterio de aceptación o asignado reescribe **solo esas celdas** de la fila de la
tarea en el Roadmap. Si el documento cambió la misma celda desde la última sincronización, la escritura se
aplaza y la siguiente sincronización levanta un conflicto `Edición simultánea` (diff campo a campo:
`Campo | App (local) | Documento (externo)`). Una fila que desaparece sin entrada `DONE` en el Agentslog
levanta `Fila desaparecida del Roadmap` (BR-003). Una entrada ilegible no frena al resto: queda listada en
el header y se notifica a los miembros por la campana.

## 6. Ambigüedades y huecos

Cada test que depende de uno de estos puntos lo marca `[SUPUESTO]` y el reporte lo lista.

Origen: lectura del código, **sin verificar en navegador** salvo donde se indica. Un punto pasa a ser un
bug (fila `BUG-…` del Roadmap y del reporte) solo después de reproducirlo en la corrida del bloque que lo
ejercita; hasta entonces es una hipótesis (`HYPOTHESIS`), no un hecho. Ciertos sin necesidad de navegador,
porque el control no existe en ninguna plantilla: A-01, A-02 y A-03; y A-11 (el socket solo maneja
`notifications.changed`).

**Estado después de la corrida de la suite (2026-11-20).** Verificados en el navegador y registrados como bug:
A-04 → BUG-25, A-05 → BUG-26, A-06 → BUG-24, A-09 → BUG-23, A-10 → BUG-22, A-11 → BUG-27 (el tablero tampoco
se refresca después de `Sincronizar ahora`), A-12 → BUG-20, A-15 → BUG-29. A-13 quedó resuelto: las subtareas
son tarjetas propias del tablero (WR-3b cuenta en la columna EN DESARROLLO, y los conteos de Progreso
coinciden con las columnas). A-08 no se ejercitó (la suite restaura la fila con `Restaurar la fila en el
Roadmap`); sigue sin verificar en navegador. A-07 es un dato del seed, no de la UI.

**Estado después de los arreglos (2026-11-24).** A-04 (BUG-25), A-06 (BUG-24), A-10 (BUG-22), A-11 (BUG-27) y
A-12 (BUG-20) están arreglados: el detalle y el tablero ofrecen solo los pasos del rol, un drop rechazado dice por
qué, los mensajes de la API se muestran en español, el tablero en pantalla relee sus tareas después de
`Sincronizar ahora` (sigue sin haber push de otra cosa que notificaciones: es el header el que avisa) y un actor
desactivado deja de ser asignable. Lo que este mapa dice del código en §1 a §5 (por ejemplo, que solo la API
rechaza con un 403 en inglés) describe el estado anterior. A-15 (BUG-29) quedó
arreglado el 2026-12-03 (ADR-031), y el mismo día A-05 (BUG-26, ADR-032: sincronizar pide `task.write`) y A-09
(BUG-23, ADR-033: el tablero pide el revisor), y A-02 se resolvió (GAP-67, ADR-036: el header quita miembros), igual que A-03 (GAP-68: el detalle muestra y
agrega comentarios).

| ID   | Qué                                                                                                                                                                                                                    | Efecto en la suite                                                                                                         |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A-01 | El escenario pide crear el proyecto "con líder"; el formulario de creación no tiene ese campo: el líder se fija después en Configuración del proyecto (`Responsable`).                                                 | El test crea y luego fija el líder en Configuración; el hueco va al reporte.                                               |
| A-02 | No había control en la UI para quitar a un miembro de un proyecto; resuelto el 2026-12-03 (GAP-67): el header lo quita, con confirmación (ADR-036).                                                                    | "Baja de miembro" es un test real. "Cambio de equipo" sigue usando la desactivación en Equipo: quien deja la organización. |
| A-03 | No había UI de comentarios en el detalle de tarea; resuelto el 2026-12-03 (GAP-68): lista cada uno con autor y hora y deja escribir a cualquier miembro.                                                               | "Comentarios en tarea" es un test real.                                                                                    |
| A-04 | El detalle de tarea muestra los botones de transición y `Asignar` a todos; solo la API rechaza (403 en inglés).                                                                                                        | El test de VIEWER/DEVELOPER los afirma ausentes como pide el escenario y queda como bug esperado.                          |
| A-05 | `Sincronizar ahora` está abierto a cualquier miembro, VIEWER incluido (cliente y API). ¿Es una acción permitida a un lector?                                                                                           | [SUPUESTO] se considera una acción: el test de VIEWER lo reporta.                                                          |
| A-06 | Un drop ilegal devuelve la tarjeta sin explicar por qué; el escenario pide "se explica por qué". Cualquiera puede arrastrar (VIEWER incluido) y la API rechaza con un mensaje en inglés.                               | El test afirma la explicación como pide el escenario y queda como bug esperado.                                            |
| A-07 | WR-6 está PENDIENTE con asignado (Demo Human) en el seed, aunque PENDIENTE significa "sin asignar".                                                                                                                    | No se usa WR-6 como testigo de PENDIENTE.                                                                                  |
| A-08 | En una fila desaparecida, `Conservar versión del documento` cierra la tarea como TERMINADA sin decirlo.                                                                                                                | El test de restauración usa `Restaurar la fila en el Roadmap`.                                                             |
| A-09 | Con aprobación QA requerida, arrastrar a QA siempre falla (el tablero no manda revisor).                                                                                                                               | Verificado; arreglado el 2026-12-03 (ADR-033). Cubierto en Settings → efecto en el tablero.                                |
| A-10 | Los mensajes de error de la API llegan en inglés (`This dependency would create a cycle`, `Missing permission: …`, `Remove or move its subtasks first`). El escenario pide "errores entendibles" en una UI en español. | Los tests afirman el texto que se ve y el reporte lo lista como bug de idioma.                                             |
| A-11 | El tablero no se refresca por WebSocket (el socket solo trae notificaciones): un cambio de otra persona aparece al recargar.                                                                                           | Las esperas usan el estado de la UI tras una acción o una recarga; el push por WebSocket se verifica en la campana.        |
| A-12 | "Desactivación → desaparece de asignaciones": la desactivación no desasigna (BR-007 dice que no puede ser asignado; BUG-08 desasigna solo al quitar al miembro).                                                       | [SUPUESTO] "desaparece de asignaciones" = no figura entre los candidatos de `Asignar a`.                                   |
| A-13 | La subtarea en EN_DESARROLLO (WR-3b) ¿cuenta para el límite WIP de la columna?                                                                                                                                         | [SUPUESTO] cuenta toda tarea en ese estado; el test fija el límite con margen.                                             |
| A-14 | El escenario "Sprint completo" pide que la PM cree una épica: la UI no tiene cómo crear épicas ni fases (la API sí, `POST /projects/:id/epics`); vienen del seed o de un Roadmap YAML.                                 | El sprint usa la épica sembrada Payments; "cerrar la épica" es dejar todas sus tareas en TERMINADA.                        |
| A-15 | Asignar una tarea en PM Hub escribe el responsable en su fila del Roadmap pero no el estado ASIGNADA (el paso 3 de la sincronización escribe solo algunos movimientos): la fila queda en PENDIENTE.                    | Verificado en el bloque 7; fue la causa de BUG-29, arreglado el 2026-12-03 (ADR-031).                                      |

`data-testid`: no hay ninguno en `apps/web/src`. La suite usa roles y nombres accesibles; donde no hay un
gancho accesible (columnas del tablero, tarjetas, formularios sin nombre) usa el id o la clase que existe y
lo lista en el reporte como `data-testid` faltante.
