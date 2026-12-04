# Reporte de la suite E2E de UI

Roadmap TEST-02. Resultado de recorrer PM Hub como lo usan sus personas y agentes, rol por rol, con la suite
`apps/web/e2e/` (Playwright). Cómo correrla: `docs/testing.md`. Mapa de pantallas y permisos:
`docs/qa/mapa-funcional.md`. Datos: `docs/qa/inventario-datos.md`.

Convenciones de resultado:

- **OK**: el escenario se cumple tal como está escrito.
- **BUG-nn (esperado)**: el test afirma el escenario tal como está escrito y esa aserción falla por un bug
  reproducido. Solo esa aserción va dentro de `expectBug()`: los pasos anteriores corren como siempre (si se
  rompen, el test falla), la suite sigue verde mientras el bug esté, y el test falla avisando cuando el bug se
  arregla. Cada `BUG-nn` tiene su fila en `docs/Roadmap.md`.
- **OK (BUG-nn arreglado)**: el escenario reprodujo ese bug y pasa desde su arreglo; su aserción ya no va dentro
  de `expectBug()`.
- **fixme**: no existe UI para el escenario; el test queda registrado sin pasos.
- **[SUPUESTO]**: el test resuelve una ambigüedad del mapa funcional (`A-nn`) de una forma que hay que
  confirmar.

## Resumen

| Bloque                           | Tests  | OK     | Falla esperada (bug) | fixme |
| -------------------------------- | ------ | ------ | -------------------- | ----- |
| Setup y humo por rol             | 10     | 10     | —                    | —     |
| 1. Equipo y roles                | 13     | 12     | —                    | 1     |
| 2. Proyectos                     | 10     | 10     | —                    | —     |
| 3. Tareas y jerarquía            | 14     | 13     | —                    | 1     |
| 4. Kanban y circuito             | 16     | 16     | —                    | —     |
| 5. Sincronización con documentos | 9      | 9      | —                    | —     |
| 6. Vistas de seguimiento         | 16     | 16     | —                    | —     |
| 7. Recorridos integrales         | 9      | 9      | —                    | —     |
| **Total**                        | **97** | **95** | **—**                | **2** |

La primera fila suma los 4 tests del setup (reset y alta de las personas por la UI) y los 6 de humo. Corrida
completa con `pnpm test:e2e:ui`: ver el final de este archivo.

**Arreglados el 2026-11-24**: BUG-20, BUG-21, BUG-22, BUG-24, BUG-25, BUG-27, BUG-28 y BUG-30 (ver la tabla de
bugs). Sus tests ya no van dentro de `expectBug()` y pasan; BUG-21 y BUG-30 no tenían test propio y ahora lo tienen
(el page object del header usa el nombre accesible del selector de rol; Auditoría afirma el nombre del responsable,
los campos en español y que no queda ningún id).

**Arreglado el 2026-12-03**: BUG-29 (ADR-031): la asignación y los movimientos que no anotan nada en el Agentslog
escriben el estado en la fila, y resolver conservando el documento deja de disputar el paso siguiente. También
BUG-26 (ADR-032): `Sincronizar ahora` y su ruta piden `task.write`, así que un VIEWER ya no la tiene; y BUG-23
(ADR-033): donde el proyecto exige revisor, el tablero lo pide antes de pasar la tarea a QA.

**No queda ningún bug de la suite abierto, ni escenarios `fixme`.** Quitar a un miembro (A-02) y comentar una
tarea (A-03) tienen control desde el 2026-12-03 (GAP-67, GAP-68) y son recorridos reales.

**Lo que sigue en inglés después de BUG-22.** La UI traduce cada frase conocida de la API
(`apps/web/src/app/core/api-messages.ts`, que hay que mantener al día con los mensajes de `apps/api/src`), las
respuestas propias del framework (`Internal server error`, `Forbidden resource`, `Unauthorized`, el 429 del
throttler) y el motivo de la notificación `Falló la sincronización`, que la API guarda en inglés; queda en
inglés el detalle que escribe el parser de un documento ilegible (lo que sigue a `No se guardó:` y el motivo de cada
entrada ilegible), los mensajes de la validación de los formularios del lado de la API (`title must be …`, que la UI
evita con su propia validación) y cualquier mensaje nuevo de la API que no se agregue a esa tabla: se muestra tal
como llega, nunca se oculta.

**Efecto de BUG-20 en otras pantallas.** Una persona o un agente desactivado sale también de la lista de Miembros del
header y del selector `Responsable` de Configuración (conserva la membresía: al reactivarlo vuelve). Las tareas que tenía
siguen a su nombre; en `Por agente` se cuentan entre las `sin agente` (la nota lo dice: "de un agente
desactivado").

## Supuestos y huecos de la UI

| ID   | Qué se supuso                                                                                                                                             | Dónde         |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| A-01 | El líder se fija después de crear el proyecto, en su Configuración: el formulario de creación no tiene ese campo                                          | Bloque 2      |
| A-02 | No había UI para quitar a un miembro de un proyecto; resuelto el 2026-12-03 (GAP-67, ADR-036). "Cambio de equipo" sigue usando la desactivación en Equipo | Bloques 1 y 7 |
| A-03 | No había UI de comentarios; resuelto el 2026-12-03 (GAP-68)                                                                                               | Bloque 3      |
| A-05 | `Sincronizar ahora` es una acción, y un VIEWER no debería tenerla (BUG-26, resuelto: ADR-032)                                                             | Bloque 4      |
| A-12 | "Desaparece de asignaciones" = no figura entre las opciones de `Asignar a` ni tiene carril en `Por agente` (BUG-20, arreglado)                            | Bloque 1      |
| A-14 | No hay UI para crear épicas: el sprint usa la épica sembrada Payments, y "cerrar la épica" es dejar todas sus tareas en TERMINADA                         | Bloque 7      |
| A-15 | Asignar en la app no escribe ASIGNADA en el Roadmap (diseño documentado del paso 3 de la sincronización); fue la causa de BUG-29, arreglado (ADR-031)     | Bloque 7      |

Comportamientos por diseño que la suite confirmó y no son bugs: las tareas creadas en la app reciben IDs
`PMH-n` (`docs/domain-model.md`); el aviso de una entrada ilegible no le llega a la campana de quien sincronizó
(lo ve en el header), sí a los demás miembros; una fase sin tareas iniciadas no dibuja barras en la Línea de
tiempo; un arrastre que cruza una columna legal termina en esa columna (por eso el drop ilegal de la suite es
PENDIENTE → EN DESARROLLO).

**Observación sin fila de bug (riesgo, no reproducido como falla de un usuario):** la API limita 100 pedidos por
minuto **por ruta y por IP** (`@nestjs/throttler`, clave clase + handler). `GET /projects/:id` se pide en cada
carga de una página de proyecto, para cualquier proyecto y cualquier persona: la segunda corrida completa de la
suite lo alcanzó (429) con un test que recargaba páginas de proyecto de cuatro roles en pocos segundos. Varias
personas detrás de una misma IP (una oficina con NAT, un proxy) comparten esos 100 por minuto. La suite ahora se
mueve dentro de un proyecto por sus pestañas y enlaces, como una persona, y un fixture hace fallar con un mensaje
claro cualquier test que reciba un 429.

## Matriz escenario × rol × resultado

### Bloque 1 — Equipo y roles (`specs/01-equipo-y-roles/`)

| Escenario                                                                                 | Rol                   | Resultado                                                   |
| ----------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------- |
| Alta de persona desde Equipo: queda Activa y puede iniciar sesión                         | ADMIN                 | OK                                                          |
| Alta de agente IA con firma en el registro y rol de etapa; entra en la tabla de identidad | ADMIN                 | OK                                                          |
| Persona desactivada no puede iniciar sesión                                               | ADMIN → persona       | OK (mensaje genérico `Email o contraseña inválidos.`)       |
| `Mostrar inactivos (n)` vuelve a mostrar a la persona; `Activar` la recupera              | ADMIN                 | OK                                                          |
| Persona desactivada desaparece de las asignaciones (`Asignar a`) [SUPUESTO A-12]          | ADMIN                 | OK (BUG-20 arreglado)                                       |
| Agente IA desactivado desaparece de las asignaciones [SUPUESTO A-12]                      | ADMIN                 | OK (BUG-20 arreglado): tampoco tiene carril en `Por agente` |
| Catálogo de roles y Equipo en solo lectura sin `roles.manage` / `actors.manage`           | DEVELOPER             | OK                                                          |
| Quitar `task.write` a DEVELOPER le saca `Nueva tarea`; devolverlo se lo devuelve          | ADMIN + DEVELOPER     | OK                                                          |
| Dar `task.qa.approve` a DEVELOPER le muestra `Aprobar` en revisión                        | ADMIN + DEVELOPER     | OK                                                          |
| El catálogo no deja sin nadie con `roles.manage`                                          | ADMIN                 | OK, con el aviso en español (BUG-22 arreglado)              |
| Alta de miembro como QA: ve el proyecto (y no otro) y puede aprobar                       | ADMIN + miembro nuevo | OK                                                          |
| Revocar el rol de proyecto le quita las acciones del rol                                  | ADMIN + miembro       | OK                                                          |
| Baja de miembro: sus asignaciones y roles desaparecen de la UI                            | ADMIN + miembro       | OK (GAP-67)                                                 |
| Un DEVELOPER ve a los miembros sin control para quitarlos                                 | DEVELOPER             | OK                                                          |

Corrida: 16 pasan (2 como falla esperada de BUG-20), 1 fixme; 1,5 min con setup. Con BUG-20 arreglado (2026-11-24):
16 pasan, 1 fixme; 2,6 min con setup. Con GAP-67 (2026-12-03) la baja de miembro dejó de ser `fixme` y se sumó el
control ausente para un DEVELOPER: los 4 de `miembros.spec.ts` pasan.

### Bloque 2 — Proyectos (`specs/02-proyectos/`)

| Escenario                                                                                                                                                            | Rol                   | Resultado                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Crear proyecto con `Explorar…` y `Peso igual entre hojas`: se andamian `Roadmap.md` y `Agentslog.md`, quien lo crea queda OWNER y la configuración guarda el cálculo | ADMIN                 | OK                                                                                                                         |
| Líder del proyecto [SUPUESTO A-01]: el formulario no tiene campo; se fija en Configuración (`Responsable`) y se ve en el header y en Mis proyectos                   | ADMIN (OWNER)         | OK, con el hueco A-01                                                                                                      |
| Mis proyectos: estado, tareas activas, vencidas, agentes activos y conflictos de cada proyecto coinciden con el seed                                                 | ADMIN                 | OK                                                                                                                         |
| Tareas activas = tarjetas en ASIGNADA + EN DESARROLLO + QA del tablero; progreso = barra "Progreso del proyecto"                                                     | ADMIN                 | OK                                                                                                                         |
| Una tarea con vencimiento pasado suma una vencida (y no una activa, está PENDIENTE)                                                                                  | PROJECT_MANAGER       | OK                                                                                                                         |
| La configuración del proyecto es de solo lectura sin `project.update`                                                                                                | PROJECT_MANAGER       | OK                                                                                                                         |
| Con PROJECT_ADMIN asignado desde el header, la misma persona edita y guarda la configuración                                                                         | OWNER + PROJECT_ADMIN | OK                                                                                                                         |
| Límite WIP de desarrollo: la columna muestra `n/límite` y `excedido` cuando se pasa                                                                                  | OWNER                 | OK                                                                                                                         |
| Revisor independiente exigido: el tablero pide el revisor antes de pasar a QA y cancelar no mueve nada; el detalle también deja elegirlo                             | OWNER                 | OK (BUG-23 arreglado, ADR-033); el selector de rol por miembro del header se ubica por su nombre propio (BUG-21 arreglado) |
| Cierre inmediato: con 5 min WR-1 (iniciada 2 min antes de cerrar) lleva la marca; con 1 min no                                                                       | OWNER                 | OK                                                                                                                         |

Corrida: 14 pasan, dos veces seguidas; 1,8 min con setup.

### Bloque 3 — Tareas y jerarquía (`specs/03-tareas-y-jerarquia/`)

| Escenario                                                                                                                                             | Rol             | Resultado                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------- |
| Crear una tarea vacía: un mensaje en español por título, criterio e instancia superior; no se crea                                                    | PROJECT_MANAGER | OK                                                            |
| Fechas fuera de orden: el formulario lo explica y no crea la tarea                                                                                    | PROJECT_MANAGER | OK                                                            |
| Tarea completa (épica, prioridad Alta, tres fechas en orden): tarjeta en PENDIENTE con prioridad y ubicación; el detalle muestra todo                 | PROJECT_MANAGER | OK (el ID es `PMH-n`, como dice `docs/domain-model.md`)       |
| El criterio de aceptación se cambia pero no se vacía (BR-009)                                                                                         | PROJECT_MANAGER | OK                                                            |
| Un DEVELOPER crea una tarea                                                                                                                           | DEVELOPER       | OK                                                            |
| Subtareas: el progreso del padre pasa a "Derivado de las subtareas", su campo se deshabilita y se recalcula (40 → 60 → 30); Progreso muestra lo mismo | PROJECT_MANAGER | OK                                                            |
| Dependencia declarada: la tarjeta dice `Depende de 1 · 1 abierta`, `Solo bloqueadas` la incluye, la vista Dependencias muestra qué espera a qué       | PROJECT_MANAGER | OK                                                            |
| Dependencia en círculo: se rechaza y no se guarda                                                                                                     | PROJECT_MANAGER | OK                                                            |
| El rechazo del ciclo se explica en español                                                                                                            | PROJECT_MANAGER | OK (BUG-22 arreglado): `Esa dependencia cerraría un ciclo: …` |
| Quitar una tarea con subtareas está bloqueado y explica por qué                                                                                       | PROJECT_MANAGER | OK                                                            |
| Quitar una tarea sin subtareas (borrado lógico): sale del tablero y su dirección dice que se quitó                                                    | PROJECT_MANAGER | OK                                                            |
| `Conservar` cancela la confirmación                                                                                                                   | PROJECT_MANAGER | OK                                                            |
| Un DEVELOPER edita pero no ve `Quitar tarea`                                                                                                          | DEVELOPER       | OK                                                            |
| Comentar una tarea: queda visible con su autor                                                                                                        | DEVELOPER + PM  | OK (GAP-68)                                                   |
| Una VIEWER también comenta: la API solo pide ser miembro                                                                                              | VIEWER          | OK                                                            |

Corrida: 17 pasan (1 como falla esperada de BUG-22), 1 fixme; 2,1 min con setup. Desde el 2026-11-24 el rechazo
se afirma sin `expectBug()`. Con GAP-68 (2026-12-03) los comentarios dejaron de ser `fixme` y se sumó el de
una VIEWER: los 6 de `quitar-y-comentar.spec.ts` pasan.

### Bloque 4 — Kanban y circuito (`specs/04-kanban-y-circuito/`)

| Escenario                                                                                                                                  | Rol                                 | Resultado                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| Arrastrar una tarjeta ASIGNADA a EN DESARROLLO: queda ahí, con asignación fija, también al recargar                                        | DEVELOPER                           | OK                                                                                              |
| Un paso legal sin permiso (reabrir una TERMINADA arrastrando) se rechaza y la tarjeta vuelve                                               | DEVELOPER                           | OK (BUG-25 arreglado): no se manda; la tarjeta vuelve y el tablero dice que falta `task.reopen` |
| Drop ilegal (PENDIENTE sobre EN DESARROLLO): la tarjeta vuelve y la tarea no se mueve                                                      | ADMIN                               | OK                                                                                              |
| Drop ilegal: el tablero explica por qué                                                                                                    | ADMIN                               | OK (BUG-24 arreglado): `primero hay que asignarla`                                              |
| Drop que cruza una columna legal (EN DESARROLLO soltada en TERMINADA, pasando por QA): no se queda en QA, vuelve y el tablero dice por qué | ADMIN                               | OK (BUG-24 arreglado; test agregado el 2026-11-24)                                              |
| El DEVELOPER asigna, arrastra a EN DESARROLLO, envía a QA; en revisión no ve Aprobar ni Rechazar                                           | DEVELOPER                           | OK                                                                                              |
| La QA aprueba desde En revisión y la tarea queda TERMINADA                                                                                 | QA                                  | OK                                                                                              |
| La QA rechaza: sin motivo se le pide; con motivo la tarea vuelve a EN DESARROLLO y el desarrollador ve el motivo y a la QA en el historial | QA → DEVELOPER                      | OK                                                                                              |
| Reasignar una tarea bloqueada en EN DESARROLLO: el DEVELOPER no puede (`task.reassign.locked`), la PM sí                                   | DEVELOPER, PM                       | OK (BUG-25 arreglado): el DEVELOPER ya no ve `Asignar a`                                        |
| La PM reabre una tarea TERMINADA                                                                                                           | PROJECT_MANAGER                     | OK                                                                                              |
| Historial de la tarea y Auditoría nombran a quien hizo cada paso (creación, asignación, cambios de estado, aprobación)                     | PM leyendo lo que hicieron DEV y QA | OK                                                                                              |
| VIEWER: tablero, revisión, detalle y configuración sin los controles que piden permisos                                                    | VIEWER                              | OK                                                                                              |
| VIEWER: el detalle no le ofrece pasos de estado ni asignación                                                                              | VIEWER                              | OK (BUG-25 arreglado)                                                                           |
| VIEWER: las tarjetas no se pueden arrastrar                                                                                                | VIEWER                              | OK (BUG-25 arreglado): no se arrastran ni mandan nada                                           |
| VIEWER: no puede sincronizar [SUPUESTO A-05]                                                                                               | VIEWER                              | OK (BUG-26 arreglado)                                                                           |
| Límite WIP de QA excedido al soltar: la columna dice `2/1 excedido`, avisa, y el movimiento ocurre                                         | OWNER                               | OK                                                                                              |

Corrida: 19 pasan (4 como falla esperada: BUG-24, BUG-25 ×2, BUG-26); 2,2 min con setup. Con BUG-24 y BUG-25
arreglados (2026-11-24) el bloque tiene 16 tests: 15 OK y 1 falla esperada (BUG-26). Con BUG-26 arreglado
(2026-12-03) los 16 pasan.

### Bloque 5 — Sincronización con documentos (`specs/05-sync-documentos/`)

Todo sobre las copias de los documentos demo (`apps/web/e2e/.work/docs/`) y sobre un proyecto con un Roadmap en
formato YAML que el test crea por la UI (las entradas ilegibles solo existen en ese formato).

| Escenario                                                                                                                                                                  | Rol                     | Resultado             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | --------------------- |
| Una fila nueva (WR-7) y un título cambiado (WR-4) en el Roadmap aparecen en el tablero al sincronizar desde el header (`1 creadas`, `0 conflictos`)                        | OWNER                   | OK                    |
| El tablero en pantalla se actualiza después de `Sincronizar ahora`                                                                                                         | OWNER                   | OK (BUG-27 arreglado) |
| Editar título y criterio de WR-2 en la UI reescribe su fila del Roadmap, que sigue siendo una; Documentos la encuentra con resaltado                                       | OWNER                   | OK                    |
| Edición simultánea (documento y UI) levanta `Edición simultánea` con el diff `Resultado (título)`; `Conservar versión de la app` lleva el título de la app al Roadmap      | OWNER                   | OK                    |
| La PM recibe el aviso del conflicto en la campana sin recargar (push por WebSocket) y Mis proyectos cuenta 1 conflicto abierto                                             | PROJECT_MANAGER         | OK                    |
| `Conservar versión del documento` deja a la tarea con el título del Roadmap; `Resueltos` lo muestra con la resolución                                                      | OWNER                   | OK                    |
| Sin `conflict.resolve` se ve el conflicto, sin botones y con la explicación                                                                                                | DEVELOPER               | OK                    |
| Fila desaparecida: tarjeta y detalle avisan `Sin fila en el Roadmap`; Conflictos ofrece `Restaurar la fila en el Roadmap`; la fila vuelve (una sola) y el aviso se va      | OWNER                   | OK                    |
| Entrada ilegible: el header dice cuál y en qué línea, las legibles entran al tablero, la PM recibe el aviso por push (quien sincronizó no: lo ve en el header, por diseño) | OWNER + PROJECT_MANAGER | OK                    |
| Sincronización fallida (bloque yaml sin cerrar): el header dice que no se pudo sincronizar y a la PM le llega `Falló la sincronización` por push                           | OWNER + PROJECT_MANAGER | OK                    |

Corrida: 12 pasan dos veces seguidas (1 como falla esperada de BUG-27); 1,8 min con setup. Desde el 2026-11-24
(BUG-27 arreglado) el tablero en pantalla se afirma sin `expectBug()`. El caso de la sincronización fallida se agregó después y corrió en la corrida completa.

### Bloque 6 — Vistas de seguimiento (`specs/06-vistas-y-seguimiento/`)

| Escenario                                                                                                                                   | Rol             | Resultado                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | --------------------------------------------------------- |
| Panel: 2 proyectos activos, 13 tareas, `3 Pendiente`, `1 Asignada`, `3 En desarrollo`, `1 QA`, `5 Terminada`, `2 bloqueadas` (las del seed) | PROJECT_MANAGER | OK                                                        |
| Panel: una VIEWER de los mismos proyectos ve los mismos totales                                                                             | VIEWER          | OK                                                        |
| Carga de trabajo: proyecto + `Agentes IA` muestra el trabajo de Demo Agent y Codex, y nadie más                                             | ADMIN           | OK                                                        |
| Carga de trabajo: las personas sin tareas aparecen como `Sin tareas asignadas`                                                              | ADMIN           | OK                                                        |
| Carga de trabajo: estado `EN DESARROLLO` muestra las tres tareas en desarrollo                                                              | ADMIN           | OK                                                        |
| Progreso: los conteos por estado coinciden con las columnas del tablero                                                                     | VIEWER          | OK                                                        |
| Progreso: la fase Discovery (dos tareas terminadas) está al 100 %                                                                           | VIEWER          | OK                                                        |
| Línea de tiempo: agrupa por fase; una fase sin tareas iniciadas lo dice                                                                     | PROJECT_MANAGER | OK                                                        |
| Esperando: WR-5 bloqueada con su motivo y la decisión que necesita                                                                          | PROJECT_MANAGER | OK                                                        |
| Por agente: carril de Codex (2 tareas) y de Demo Agent (1); `2 tareas sin agente`                                                           | PROJECT_MANAGER | OK                                                        |
| Seguimiento: sin dos semanas completas de historia no estima fecha (BR-016)                                                                 | PROJECT_MANAGER | OK                                                        |
| Riesgos: camino crítico WR-3 → WR-4 → WR-6 y ninguna señal                                                                                  | PROJECT_MANAGER | OK                                                        |
| Riesgos: una tarea vencida aparece en `Fuera de plazo (1)` y el proyecto deja el verde                                                      | PROJECT_MANAGER | OK                                                        |
| Informe: se lee y se descarga `informe-mobile-app-revamp-<fecha>.md`, sin HTML                                                              | VIEWER          | OK                                                        |
| Documentos: la búsqueda resalta cada coincidencia y cuenta las líneas                                                                       | PROJECT_MANAGER | OK                                                        |
| Documentos: la navegación por secciones lleva al encabezado sin salir de la página                                                          | PROJECT_MANAGER | OK (BUG-28 arreglado): baja al encabezado y le da el foco |

Corrida: 20 pasan dos veces seguidas (1 como falla esperada de BUG-28); 1,6 min con setup. Desde el 2026-11-24
(BUG-28 arreglado) la navegación por secciones se afirma sin `expectBug()`.

### Bloque 7 — Recorridos integrales (`specs/07-recorridos-integrales/`)

| Recorrido                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Roles                     | Resultado    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------ |
| **Sprint completo** (épica Payments [SUPUESTO A-14]): la PM crea dos tareas con dependencia, asigna una a un humano y otra a Codex; el desarrollador las lleva a QA; la QA rechaza una con motivo y aprueba la otra; el desarrollador ve el motivo, corrige y la reenvía; la PM aprueba lo que quedaba. Progreso: Payments 100 %; Panel: `0 QA`, `8 Terminada`; Informe: "Qué se terminó" nombra las dos; Roadmap: las tres filas en `TERMINADA`                                                        | PM, DEVELOPER, QA         | OK           |
| **Trabajo mixto humano + agente**: la PM asigna una tarea a Codex; el agente la toma en los documentos (fila `EN_DESARROLLO`, Agentslog `IN_PROGRESS`) mientras la PM edita otra tarea en la UI (write-back en su fila); al sincronizar, el carril de Codex y la actividad de agentes la muestran; un título cambiado en los dos lados se resuelve con la versión del documento; el agente la termina (`TERMINADA` + `DONE`); la auditoría separa lo hecho en la app (la PM) de lo que vino del Roadmap | PM + agente (documentos)  | OK           |
| El agente toma por los documentos una tarea asignada en la app, sin conflicto                                                                                                                                                                                                                                                                                                                                                                                                                           | PM + agente               | OK           |
| **Cambio de equipo**: una desarrolladora deja una tarea EN DESARROLLO al 60 % y se va (desactivada en Equipo; ya no entra); la PM la reasigna al desarrollador; la tarea sigue EN DESARROLLO, al 60 %, con el historial de quien la empezó y la reasignación                                                                                                                                                                                                                                            | ADMIN, PM, DEVELOPER      | OK           |
| **Visibilidad por rol** en Mobile App: VIEWER, QA, DEVELOPER y PM ven `Nueva tarea`, `Aprobar`, `Editar tarea` y `Quitar tarea` según su rol, la configuración en solo lectura y las vistas de lectura                                                                                                                                                                                                                                                                                                  | VIEWER, QA, DEVELOPER, PM | OK (4 tests) |
| **Visibilidad por rol**: un miembro de otro proyecto no ve Website Relaunch en Mis proyectos, el Panel, Carga de trabajo ni por dirección                                                                                                                                                                                                                                                                                                                                                               | Miembro de otro proyecto  | OK           |

Corrida: 13 pasan dos veces seguidas (1 entonces como falla esperada de BUG-29, arreglado el 2026-12-03); 2,5 a
3,4 min con setup.

## Bugs

| ID     | Qué                                                                             | Pasos                                                                                                                                  | Esperado                                                           | Obtenido                                                                                                                                                                                                                                                           | Estado                                                                                                                            |
| ------ | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| BUG-20 | Un actor desactivado sigue entre los asignables del proyecto                    | 1) ADMIN suma una persona como DEVELOPER a Website Relaunch; 2) la desactiva en Equipo; 3) abre WR-4 y despliega `Asignar a`           | La persona (o el agente) no figura                                 | Figura; la API recién rechaza al asignar (`Assignee is inactive`). Causa: `GET /projects/:id/members` filtra la membresía, no `Actor.isActive`; lo mismo deja el carril del agente en `Por agente`                                                                 | Arreglado 2026-11-24: `GET /projects/:id/members` filtra también `Actor.isActive`                                                 |
| BUG-22 | Los errores de la API llegan en inglés a la UI en español                       | ADMIN en Roles: `Editar` ADMIN, quitar `roles.manage`, `Guardar`                                                                       | Un aviso en español que explique el rechazo                        | `This change would leave no actor able to manage roles; refused`                                                                                                                                                                                                   | Arreglado 2026-11-24: la UI traduce los mensajes de la API (`core/api-messages.ts`)                                               |
| BUG-23 | Con revisor independiente exigido, el tablero no puede pasar ninguna tarea a QA | 1) OWNER marca `Exigir un revisor independiente…` en Mobile App; 2) arrastra MA-2 de EN DESARROLLO a QA                                | El tablero pide un revisor (o explica cómo pasarla)                | La tarjeta vuelve con `Este proyecto exige un revisor para pasar una tarea a QA.` (en inglés hasta BUG-22); solo el detalle de la tarea puede hacerlo                                                                                                              | Arreglado 2026-12-03 (ADR-033): el tablero pide el revisor antes de mandar el cambio                                              |
| BUG-24 | Un drop ilegal no dice por qué la tarjeta volvió                                | ADMIN arrastra MA-4 (PENDIENTE) a EN DESARROLLO                                                                                        | Un aviso (por ejemplo, que primero hay que asignarla)              | La tarjeta vuelve en silencio. Además, un arrastre que cruza una columna legal (EN DESARROLLO hacia TERMINADA cruza QA) termina en esa columna                                                                                                                     | Arreglado 2026-11-24: el tablero dice por qué y no deja la tarjeta en la columna que cruzó                                        |
| BUG-25 | El detalle y el tablero ofrecen pasos que el rol no puede dar                   | VIEWER abre MA-3 (QA) y arrastra MA-2 a QA                                                                                             | Sin botones de transición ni `Asignar a`; tarjetas no arrastrables | Ve `TERMINADA`, `EN DESARROLLO` y `Asignar a`; el arrastre manda el cambio y vuelve con `Missing permission: task.status.transition`                                                                                                                               | Arreglado 2026-11-24: el detalle y el tablero ofrecen solo los pasos del rol (espejo de permisos en `core/task-status-policy.ts`) |
| BUG-26 | Un VIEWER puede sincronizar el proyecto [SUPUESTO A-05]                         | VIEWER abre Mobile App                                                                                                                 | Sin `Sincronizar ahora` (no es una acción de lectura)              | El botón está y la API no pide permiso                                                                                                                                                                                                                             | Arreglado 2026-12-03 (ADR-032): la ruta pide `task.write` y el botón solo se muestra a quien la tiene                             |
| BUG-27 | El tablero en pantalla no se actualiza después de sincronizar                   | OWNER con el tablero de Website Relaunch abierto: agregar WR-8 al Roadmap y `Sincronizar ahora`                                        | La tarjeta nueva aparece                                           | El header dice `1 creadas` y el tablero no cambia hasta recargar (en un proyecto nuevo sigue diciendo `Todavía no hay tareas`)                                                                                                                                     | Arreglado 2026-11-24: el header avisa la sincronización y el tablero relee sus tareas                                             |
| BUG-28 | Los enlaces de Secciones de Documentos sacan de la página                       | PM en Documentos de Website Relaunch: clic en `Blocked`                                                                                | La vista baja al encabezado "Blocked"                              | Navega a `/dashboard#doc-line-blocked` (el `href="#…"` se resuelve contra `<base href="/">`)                                                                                                                                                                       | Arreglado 2026-11-24: el enlace lleva la ruta de la página y baja al encabezado sin navegar                                       |
| BUG-29 | El paso de un agente sobre una tarea asignada en la app levanta un conflicto    | 1) La PM asigna una tarea a Codex y sincroniza; 2) el agente pone su fila en `EN_DESARROLLO` y escribe `IN_PROGRESS`; 3) se sincroniza | La tarea pasa a EN DESARROLLO, auditada como del Roadmap           | `Edición simultánea` de Estado (`ASIGNADA` contra `EN_DESARROLLO`): la asignación no escribe ASIGNADA en la fila. Tras conservar el documento, el siguiente paso del agente (`TERMINADA`) choca otra vez, y cada paso queda auditado como acción de quien resolvió | Arreglado (2026-12-03, ADR-031)                                                                                                   |
| BUG-30 | La auditoría y el historial muestran ids y claves en crudo                      | Abrir Auditoría de Mobile App después de asignar y sincronizar                                                                         | Nombres de personas y campos en español                            | `Responsable: — → 8e48231a-…`, `Applied`, `Strategy`, `Conflict id`, `Tasks created`, `Deferred`                                                                                                                                                                   | Arreglado 2026-11-24: nombres en lugar de ids y los campos en español, en Auditoría y en el historial                             |
| BUG-21 | El selector de rol por miembro del header no tiene nombre accesible propio      | Abrir el header de un proyecto como ADMIN y leer el árbol de accesibilidad                                                             | `Rol para asignar a <nombre>` (su `aria-label`)                    | `Agregar un rol para <nombre>` (el placeholder): mat-select descarta el `[attr.aria-label]`                                                                                                                                                                        | Arreglado 2026-11-24: el selector usa el input `aria-label` de mat-select                                                         |

## `data-testid` faltantes

No hay ninguno en `apps/web/src`. Donde la suite no encontró un gancho accesible usó lo que había:

| Dónde                                                                                                                      | Qué usa la suite                            | `data-testid` sugerido                             |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------- |
| Equipo: formularios de alta y de edición (sin nombre accesible, etiquetas repetidas)                                       | `form` filtrado por su h3                   | `team-add-person`, `team-add-agent`, `team-edit`   |
| Tablero: columnas (sin rol ni nombre)                                                                                      | id `#lane-<carril>-<ESTADO>`                | `board-column-<ESTADO>`                            |
| Tablero: tarjetas (`article` sin nombre)                                                                                   | `article` filtrado por texto                | `task-card-<externalId>`                           |
| Revisión: ítems de la cola                                                                                                 | `.review-item`                              | `review-item-<externalId>`                         |
| Detalle de tarea: secciones Transición, Responsable, Subtareas, Dependencias, Historial (sin nombre)                       | `section` filtrada por su h3                | `task-transition`, `task-assignee`, …              |
| Tablero: contador "n de m tareas"                                                                                          | `.board-toolbar__count`                     | `board-count`                                      |
| Tablero: aviso de límite WIP tras soltar                                                                                   | `.wip-notice`                               | `board-wip-notice`                                 |
| Header del proyecto: avisos de la sincronización (entradas ilegibles, ciclos)                                              | `.sync-entry-errors`                        | `sync-entry-errors`                                |
| Detalle de tarea: título (h2 junto a los h2 del header, como "Miembros") y línea de estado (un `<p>` sin nombre)           | `h2.task-title`, `p` filtrado por "Estado:" | `task-title`, `task-status-line`                   |
| Detalle de tarea: ID del Roadmap                                                                                           | `p.task-id`                                 | `task-external-id`                                 |
| Conflictos: tarjetas (`section` sin nombre)                                                                                | `section.conflict-card` filtrada por su h3  | `conflict-<kind>-<taskId>`                         |
| Auditoría: tabla (sin caption ni nombre, a diferencia de las demás)                                                        | `table.audit-table`                         | `audit-table` (o un `aria-label`)                  |
| Mis proyectos: formulario de creación (sin nombre accesible)                                                               | `form.create-form`                          | `project-create-form`                              |
| Progreso: nodo del proyecto y sus conteos                                                                                  | `section.progress-node`, `ul.status-counts` | `progress-project`, `progress-counts`              |
| Esperando: ítems por tipo                                                                                                  | `li[data-kind]`                             | (sirve `data-kind`; falta el nombre accesible)     |
| Seguimiento: frase del pronóstico                                                                                          | `.pace-forecast`                            | `pace-forecast`                                    |
| Selects de Material vacíos (Carga de trabajo): la etiqueta tapa el control y Playwright no puede hacer clic en el combobox | clic en el `mat-form-field`                 | — (es del componente; los tests usan `pickOption`) |

## Corridas completas (`pnpm test:e2e:ui`, servidores levantados por Playwright)

| Fecha      | Tests | Resultado                                                                    | Duración | Nota                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------- | ----- | ---------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-20 | 95    | 93 pasan (10 como falla esperada, marcada entonces con `test.fail`), 2 fixme | 10,7 min | Primera corrida completa                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-11-20 | 96    | 92 pasan, 2 fallan, 2 fixme                                                  | 10,2 min | Con `expectBug()` y el caso de sincronización fallida. Las 2 fallas: 429 de la API en `GET /projects/:id` en la visibilidad por rol (ver la observación del resumen)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-20 | 96    | **94 pasan, 2 fixme**, salida 0                                              | 10,3 min | La visibilidad por rol navega por las pestañas del proyecto; los 10 bugs se reproducen dentro de `expectBug()` y ninguno aparece como arreglado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-24 | 97    | **95 pasan, 2 fixme**, salida 0                                              | 8,3 min  | Con BUG-20, 21, 22, 24, 25, 27, 28 y 30 arreglados: sus tests sin `expectBug()`, uno nuevo (el drop que cruza QA); quedan como falla esperada BUG-26 y BUG-29. Antes de esta corrida se arreglaron dos carreras de la suite: `ProjectShell.syncNow()` daba por terminada la sincronización antes de que respondiera (el botón todavía decía `Sincronizar ahora`), y una vez hizo que BUG-29 pareciera arreglado; y `KanbanPage.move()` espera la respuesta del arrastre antes de abrir el detalle o recargar. Una falla vista una vez, sin explicar, que no se repitió en la corrida completa siguiente ni en dos corridas más del bloque 5: la PM (y el ADMIN, que fue quien sincronizó) ya tenían 1 notificación sin leer al empezar `conflictos.spec.ts:34`, justo después del reset |
| 2026-12-03 | 97    | 92 pasan, 3 fallan, 2 fixme                                                  | 9 min    | Con BUG-29 arreglado (ADR-031). Dos de las fallas eran una expresión regular mal escrita en `trabajo-mixto.spec.ts` (el bloque 7, corregido, pasa 13/13). La tercera es la falla vista el 2026-11-24, ahora explicada: el aviso de fase Discovery completada sobre los datos de ejemplo (GAP-64)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-12-03 | 97    | **95 pasan, 2 fixme**, salida 0                                              | 8,5 min  | Con GAP-64: el seed marca como ya anunciadas las fases que sus datos traen terminadas (Planning de Mobile App y Discovery de Website Relaunch), así la primera sincronización tras el reset no avisa nada                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2026-12-03 | 97    | **95 pasan, 2 fixme**, salida 0                                              | 7,7 min  | Con BUG-26 arreglado (ADR-032): el test de VIEWER afirma que no tiene `Sincronizar ahora`; no queda ningún test dentro de `expectBug()`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-12-03 | 97    | **95 pasan, 2 fixme**, salida 0                                              | 7,9 min  | Con BUG-23 arreglado (ADR-033): el escenario del revisor independiente afirma que el tablero lo pide antes de pasar a QA, que cancelar no manda nada y que el detalle sigue dejando elegirlo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

Cada bloque además se corrió por separado (dos veces seguidas los bloques 2, 5, 6 y 7) con los mismos resultados.
No está conectada a CI: corre en la máquina de desarrollo contra la base `pmhybrid_e2e_ui`.
