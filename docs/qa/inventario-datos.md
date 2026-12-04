# Inventario de datos de prueba (suite E2E de UI)

Roadmap TEST-02a. Qué dato del seed (`apps/api/prisma/seed.ts`) sirve de **tarea testigo** para cada
caso de la suite `apps/web/e2e/`, y qué casos el seed no trae (los crea el propio test **por la UI**).

El estado que describe este archivo es el que deja `apps/web/e2e/setup/reset.ts` antes de cada spec:
base `pmhybrid_e2e_ui` vaciada y re-sembrada, documentos demo copiados a `apps/web/e2e/.work/docs/`.

## Actores

| Actor                                    | Tipo     | Origen     | Roles                                            | Uso en la suite                                    |
| ---------------------------------------- | -------- | ---------- | ------------------------------------------------ | -------------------------------------------------- |
| Demo Human (`demo-human@pmhybrid.local`) | HUMAN    | seed       | ADMIN global; OWNER de los 3 proyectos           | persona `admin` (ADMIN / OWNER)                    |
| Ana García (`ana@pmhybrid.local`)        | HUMAN    | seed       | PROJECT_MANAGER en Website Relaunch y Mobile App | asignada de WR-1 y WR-4; humano "real" del dataset |
| Demo Agent (`demo-agent@pmhybrid.local`) | AI_AGENT | seed       | AI_AGENT en los 3 proyectos                      | asignado de MA-2                                   |
| Codex (`codex@pmhybrid.local`)           | AI_AGENT | seed       | AI_AGENT en Website Relaunch y Mobile App        | asignado de WR-3, WR-3a, WR-3b, MA-3, MA-3a        |
| Paula Gestora (`e2e-pm@…`)               | HUMAN    | UI (setup) | PROJECT_MANAGER en WR y MA                       | persona `pm`                                       |
| Diego Desarrollo (`e2e-dev@…`)           | HUMAN    | UI (setup) | DEVELOPER en WR y MA                             | persona `dev`                                      |
| Quimey Calidad (`e2e-qa@…`)              | HUMAN    | UI (setup) | QA en WR y MA                                    | persona `qa`                                       |
| Valeria Lectora (`e2e-viewer@…`)         | HUMAN    | UI (setup) | VIEWER en WR y MA                                | persona `viewer`                                   |
| Oscar Externo (`e2e-outsider@…`)         | HUMAN    | UI (setup) | DEVELOPER solo en Mobile App                     | persona `outsider` (miembro de OTRO proyecto)      |

Las personas creadas por la UI y sus contraseñas de prueba están en `apps/web/e2e/personas/personas.ts`
(valores locales de la base `pmhybrid_e2e_ui`, nunca usados en otro lado).

## Proyectos

| Proyecto           | id                      | Documentos (copia)                                                             | Fases                    | Épicas                                            |
| ------------------ | ----------------------- | ------------------------------------------------------------------------------ | ------------------------ | ------------------------------------------------- |
| Website Relaunch   | `demo-website-relaunch` | `.work/docs/website-relaunch/`                                                 | Discovery, Build, Launch | Design System, Content Migration (ambas en Build) |
| Mobile App Revamp  | `demo-mobile-app`       | `.work/docs/mobile-app/`                                                       | Planning, Development    | Auth Module, Payments (ambas en Development)      |
| PM Hub (this repo) | `pmhybrid-self`         | `.work/docs/pmhybrid-self/` (copia de `docs/Roadmap.md` y `docs/Agentslog.md`) | —                        | —                                                 |

`pmhybrid-self` solo se lee: ningún test lo modifica (en el entorno de desarrollo apunta al `docs/` real del repo).

## Tareas del seed

| ID      | Proyecto | Título                   | Estado        | Asignado            | Jerarquía                           | Depende de            | Notas                                                   |
| ------- | -------- | ------------------------ | ------------- | ------------------- | ----------------------------------- | --------------------- | ------------------------------------------------------- |
| WR-1    | WR       | Kickoff workshop         | TERMINADA     | Ana García          | fase Discovery                      | —                     | 100 %                                                   |
| WR-2    | WR       | Define sitemap           | TERMINADA     | Demo Human          | fase Discovery                      | WR-1                  | 100 %                                                   |
| WR-3    | WR       | Build design system      | EN_DESARROLLO | Codex (agente)      | fase Build, épica Design System     | WR-2                  | asignado bloqueado; 2 subtareas                         |
| (WR-3a) | WR       | Color tokens             | TERMINADA     | Codex               | subtarea de WR-3                    | —                     | 100 %, sin fila en el Roadmap                           |
| (WR-3b) | WR       | Typography scale         | EN_DESARROLLO | Codex               | subtarea de WR-3                    | —                     | 40 %, sin fila en el Roadmap                            |
| WR-4    | WR       | Migrate blog content     | ASIGNADA      | Ana García          | fase Build, épica Content Migration | WR-3 (abierta)        | dependencia abierta                                     |
| WR-5    | WR       | Legal review of new copy | PENDIENTE     | —                   | fase Build                          | —                     | tabla Blocked: bloqueada, con causa y decisión          |
| WR-6    | WR       | Launch checklist         | PENDIENTE     | Demo Human          | fase Launch                         | WR-4 (abierta)        | PENDIENTE con asignado (ver ambigüedad A-07 en el mapa) |
| MA-1    | MA       | Define API contracts     | TERMINADA     | Demo Human          | fase Planning                       | —                     | 100 %                                                   |
| MA-2    | MA       | Implement auth flow      | EN_DESARROLLO | Demo Agent (agente) | fase Development, épica Auth Module | MA-1                  | 70 %, asignado bloqueado                                |
| MA-3    | MA       | Implement payments       | QA            | Codex (agente)      | fase Development, épica Payments    | MA-1                  | 90 %; 1 subtarea                                        |
| (MA-3a) | MA       | Write payments tests     | TERMINADA     | Codex               | subtarea de MA-3                    | —                     | 100 %                                                   |
| MA-4    | MA       | Security audit           | PENDIENTE     | —                   | fase Development                    | MA-2, MA-3 (abiertas) | tabla Blocked; depende de dos tareas abiertas           |

Totales tras el reset: WR 8 tareas (2 subtareas), MA 5 tareas (1 subtarea); por estado en toda la base:
TERMINADA 5, QA 1, EN_DESARROLLO 3, ASIGNADA 1, PENDIENTE 3.

## Tarea testigo por caso

| Caso                                      | Testigo                                                                                                                                            | Si no existe en el seed                                                                                                                                                                     |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tarea en cada estado                      | PENDIENTE: WR-5 / MA-4; ASIGNADA: WR-4; EN_DESARROLLO: WR-3, MA-2; QA: MA-3; TERMINADA: WR-1, WR-2, MA-1                                           | —                                                                                                                                                                                           |
| Tarea bloqueada (tabla Blocked)           | WR-5 (sin dependencias), MA-4 (con dependencias abiertas)                                                                                          | —                                                                                                                                                                                           |
| Tarea con subtareas (progreso derivado)   | WR-3 (1 terminada + 1 en desarrollo), MA-3 (1 terminada)                                                                                           | Subtarea nueva: el test la crea en WR-3 o en una tarea propia                                                                                                                               |
| Dependencias abiertas                     | WR-4 → WR-3; WR-6 → WR-4; MA-4 → MA-2, MA-3                                                                                                        | Dependencia nueva y ciclo: el test crea dos tareas propias en Mobile App, declara B → A y luego intenta A → B                                                                               |
| Asignada a agente                         | WR-3 (Codex), MA-2 (Demo Agent), MA-3 (Codex)                                                                                                      | —                                                                                                                                                                                           |
| Asignado bloqueado por EN_DESARROLLO      | WR-3 (Codex), MA-2 (Demo Agent)                                                                                                                    | —                                                                                                                                                                                           |
| Pendiente de revisión QA                  | MA-3                                                                                                                                               | En WR no hay ninguna: el circuito crea la suya                                                                                                                                              |
| Circuito completo DEVELOPER → QA → PM     | ninguna limpia (WR-4 tiene una dependencia abierta)                                                                                                | El test crea su tarea por la UI (título + criterio de aceptación únicos por corrida)                                                                                                        |
| Reapertura de TERMINADA                   | WR-1 o MA-1                                                                                                                                        | —                                                                                                                                                                                           |
| Eliminación bloqueada por subtareas       | WR-3 / MA-3                                                                                                                                        | Eliminación permitida: tarea creada por el test                                                                                                                                             |
| Límite WIP excedido                       | Website Relaunch tiene 2 tarjetas en EN DESARROLLO (WR-3 y su subtarea WR-3b: las subtareas son tarjetas propias); Mobile App tiene 1 en QA (MA-3) | Desarrollo: el test lee la cantidad de la columna y fija el límite igual y uno menos. QA: límite 1 y suelta MA-2 en QA                                                                      |
| Conflicto de sincronización               | ninguno tras el reset                                                                                                                              | El test cambia el título de WR-4, WR-6 o WR-2 en la copia del Roadmap y, distinto, en la UI, y sincroniza                                                                                   |
| Fila desaparecida del Roadmap             | ninguna                                                                                                                                            | El test borra la fila de WR-6 de la copia y sincroniza                                                                                                                                      |
| Entrada ilegible y sincronización fallida | ninguna (las entradas ilegibles solo existen en el Roadmap con formato YAML por entrada)                                                           | El test crea por la UI un proyecto sobre una carpeta propia con un Roadmap YAML: una entrada con un ": " sin comillas (ilegible) o un bloque yaml sin cerrar (falla toda la sincronización) |
| Proyecto creado por la UI                 | ninguno                                                                                                                                            | El test crea una carpeta en `.work/projects/` y el proyecto desde My Projects                                                                                                               |
| Miembro de otro proyecto                  | Oscar Externo (solo Mobile App)                                                                                                                    | —                                                                                                                                                                                           |
| Usuario / agente desactivado              | ninguno                                                                                                                                            | El test crea su propio usuario o agente desde Team y lo desactiva                                                                                                                           |
| Comentarios                               | ninguno                                                                                                                                            | El test escribe el suyo en WR-4 desde el detalle de la tarea (DEVELOPER y VIEWER)                                                                                                           |
