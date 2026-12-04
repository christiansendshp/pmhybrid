import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { LabelPipe } from '../../shared/label.pipe.js';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { actorKindLabel } from '../../core/actor-kind.js';
import { BoardMemory } from '../../core/board-query.js';
import { describeAuditChanges } from '../../core/audit-format.js';
import { AuditEvent, AuditService } from '../../core/audit.service.js';
import {
  EMPTY_HIERARCHY,
  HierarchyService,
  ProjectHierarchy,
} from '../../core/hierarchy.service.js';
import { describeHttpError } from '../../core/http-error.js';
import { newIdempotencyKey } from '../../core/idempotency-key.js';
import { ProjectContext } from '../../core/project-context.js';
import { ProjectMembers } from '../../core/project-members.js';
import { ProjectsService } from '../../core/projects.service.js';
import { ledgerDivergenceText, ledgerDiverges } from '../../core/ledger-stage.js';
import { elapsedText, stageAgeText } from '../../core/stage-age.js';
import {
  LEGAL_NEXT_STATUSES,
  canAssign,
  canTransition,
  statusLabel,
} from '../../core/task-status-policy.js';
import {
  Task,
  TaskDetail as TaskDetailModel,
  TaskStatus,
  TasksService,
} from '../../core/tasks.service.js';
import {
  TaskForm,
  TaskFormValue,
  toCreateTaskInput,
  toUpdateTaskInput,
} from '../../shared/task-form/task-form.js';
import { TaskComments } from './task-comments.js';

const HISTORY_LIMIT = 50;
const TASK_DELETE = 'task.delete';
const TASK_WRITE = 'task.write';
/** A normalization asked for again is worked in the background: look again every few seconds, a bounded number of times. */
const NORMALIZATION_WATCH_INTERVAL_MS = 2000;
const NORMALIZATION_WATCH_ATTEMPTS = 8;

/** Brief §6, §17: every task field, its hierarchy, subtasks, dependencies, agent activity and history. */
@Component({
  selector: 'app-task-detail',
  imports: [
    LabelPipe,
    DatePipe,
    DecimalPipe,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatSelectModule,
    TaskForm,
    TaskComments,
  ],
  templateUrl: './task-detail.html',
  styleUrl: './task-detail.scss',
})
export class TaskDetail implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly boardMemory = inject(BoardMemory);
  private readonly destroyRef = inject(DestroyRef);
  private readonly tasksService = inject(TasksService);
  private readonly projectsService = inject(ProjectsService);
  private readonly auditService = inject(AuditService);
  private readonly hierarchyService = inject(HierarchyService);
  private readonly projectContext = inject(ProjectContext, { optional: true });
  private readonly projectMembers = inject(ProjectMembers);
  readonly ledgerDiverges = ledgerDiverges;
  readonly divergenceText = ledgerDivergenceText;

  private destroyed = false;

  readonly task = signal<TaskDetailModel | null>(null);
  /** The project's threshold for an instant close, in minutes (Roadmap TASK-12); the default until the project is known. */
  readonly instantCloseMinutes = computed(
    () => this.projectContext?.project()?.instantCloseMinutes ?? 5,
  );
  /** How long the task has been in its stage, as the card says it (Roadmap TASK-13). */
  readonly stageAge = computed(() => {
    const task = this.task();
    return task ? stageAgeText(task.status, task.statusChangedAt) : null;
  });
  readonly history = signal<AuditEvent[]>([]);
  readonly members = this.projectMembers.list;
  readonly allTasks = signal<Task[]>([]);
  readonly hierarchy = signal<ProjectHierarchy>(EMPTY_HIERARCHY);
  readonly selectedAssigneeId = signal<string | null>(null);
  /** Who may be asked to review a task, and the one chosen for the move to QA (Roadmap SUBTASK-09.3). */
  readonly reviewers = signal<{ id: string; displayName: string; kind: 'HUMAN' | 'AI_AGENT' }[]>(
    [],
  );
  readonly selectedReviewerId = signal<string | null>(null);
  /** What to say with a move to QA or the answer to it; spent with the move (Roadmap TASK-28). */
  readonly moveNote = signal('');
  readonly selectedDependsOnId = signal<string | null>(null);
  readonly editing = signal(false);
  readonly addingSubtask = signal(false);
  /** Names this subtask form's creation, so retrying it cannot make two (Roadmap BUG-07b). */
  private subtaskKey = newIdempotencyKey();
  readonly saving = signal(false);
  readonly formError = signal<string | null>(null);
  /** Hides a doomed action only; the API enforces task.delete regardless. */
  readonly canDelete = signal(false);
  /** Creating/editing a task and declaring dependencies need `task.write`; the API enforces it regardless (Roadmap SECURITY-02). */
  readonly canWrite = signal(false);
  /** The requester's permissions in this project, for the moves and the assignment offered; the API checks them regardless. */
  readonly permissions = signal<string[]>([]);
  readonly permissionsRead = signal(false);
  readonly confirmingDelete = signal(false);
  readonly deleting = signal(false);
  readonly deleteError = signal<string | null>(null);
  /** Why the last move, assignment or dependency did not happen — shown, never swallowed (Roadmap UX-01). */
  readonly actionError = signal<string | null>(null);
  readonly acting = signal(false);
  /** The task does not exist (or was removed): a page of its own, not a blank one. */
  readonly notFound = signal(false);
  readonly loadError = signal<string | null>(null);
  /** Names for the ids the history holds: people and agents from the header, the hierarchy and the tasks from this page (Roadmap BUG-30). */
  private readonly auditNames = computed(() => {
    const { phases, epics, templates } = this.hierarchy();
    return new Map<string, string>([
      ...(this.projectContext?.actorNames() ?? new Map<string, string>()),
      ...[...phases, ...epics, ...templates].map((item): [string, string] => [item.id, item.name]),
      ...this.allTasks().map((task): [string, string] => [task.id, task.title]),
    ]);
  });
  readonly describeChanges = (event: AuditEvent) => describeAuditChanges(event, this.auditNames());
  readonly actorKindLabel = actorKindLabel;
  readonly statusLabel = statusLabel;

  /** The task above this one, for the breadcrumb. */
  readonly parentTask = computed(() => {
    const parentId = this.task()?.parentTaskId;
    return parentId ? (this.allTasks().find((other) => other.id === parentId) ?? null) : null;
  });

  /** The tasks this one could depend on: not itself, and not one it already depends on. */
  readonly otherTasks = computed(() => {
    const already = new Set(
      this.task()?.dependencies.map((dependency) => dependency.dependsOnTaskId),
    );
    return this.allTasks().filter((task) => task.id !== this.task()?.id && !already.has(task.id));
  });

  /** Where the task sits in the hierarchy, by name (brief §17 "jerarquía"). */
  readonly placement = computed(() => {
    const task = this.task();
    if (!task) {
      return [];
    }
    const { phases, epics, templates } = this.hierarchy();
    const entries = [
      { label: 'Fase', value: phases.find((phase) => phase.id === task.phaseId)?.name },
      { label: 'Épica', value: epics.find((epic) => epic.id === task.epicId)?.name },
      {
        label: 'Plantilla',
        value: templates.find((template) => template.id === task.templateId)?.name,
      },
      {
        label: 'Tarea superior',
        value: this.allTasks().find((other) => other.id === task.parentTaskId)?.title,
      },
    ];
    return entries.filter((entry): entry is { label: string; value: string } =>
      Boolean(entry.value),
    );
  });

  /** The filters the board was left with, so the way back to it does not lose them (Roadmap UX-02b). */
  boardQuery(): Params {
    return this.boardMemory.recall(this.projectId);
  }

  private get projectId(): string {
    return this.route.parent!.snapshot.paramMap.get('projectId')!;
  }

  private get taskId(): string {
    return this.route.snapshot.paramMap.get('taskId')!;
  }

  /** How long ago the task was blocked ("hace 3 d"); the date goes beside it (Roadmap TASK-31). */
  readonly blockedFor = (since: string) => elapsedText(since);

  legalNextStatuses(): TaskStatus[] {
    const current = this.task()?.status;
    return current ? LEGAL_NEXT_STATUSES[current] : [];
  }

  /**
   * The legal moves this person's role can make (Roadmap BUG-25): a VIEWER gets none, a DEVELOPER no
   * approval of a task in QA. Nothing is offered until the permissions are read.
   */
  readonly allowedNextStatuses = computed(() => {
    const current = this.task()?.status;
    const permissions = this.permissions();
    return current
      ? LEGAL_NEXT_STATUSES[current].filter((next) => canTransition(current, next, permissions))
      : [];
  });

  /** Changing the assignee needs `task.assign`, or `task.reassign.locked` while the task is in development (brief §7, Roadmap BUG-25). */
  readonly canChangeAssignee = computed(() => {
    const task = this.task();
    return task !== null && canAssign(task.status, this.permissions());
  });

  /** Whether a move to `status` carries a note: the handoff to QA, and a return or an approval from it. */
  takesNote(status: TaskStatus): boolean {
    return (
      status === 'QA' ||
      (this.task()?.status === 'QA' && (status === 'EN_DESARROLLO' || status === 'TERMINADA'))
    );
  }

  /** The note field is shown when some move the person can make takes one. */
  readonly anyMoveTakesNote = computed(() =>
    this.allowedNextStatuses().some((status) => this.takesNote(status)),
  );

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });
    // The router reuses this component when moving between a task and its
    // subtasks or parent, so every change of task id reloads the view.
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.editing.set(false);
      this.addingSubtask.set(false);
      this.confirmingDelete.set(false);
      this.deleteError.set(null);
      this.actionError.set(null);
      this.notFound.set(false);
      this.loadError.set(null);
      void this.load();
    });
  }

  private async load(): Promise<void> {
    // Asked as the page opens, while the header's own request is on its way, so the two make one.
    const members = this.projectMembers.load(this.projectId);
    try {
      await this.reload();
    } catch (error) {
      this.task.set(null);
      if (error instanceof HttpErrorResponse && error.status === 404) {
        this.notFound.set(true);
      } else {
        this.loadError.set(describeHttpError(error, 'No se pudo cargar la tarea.'));
      }
      return;
    }
    const [, allTasks, hierarchy, permissions, reviewers] = await Promise.all([
      members,
      this.tasksService.listForProject(this.projectId),
      this.hierarchyService.load(this.projectId),
      this.projectsService.myPermissions(this.projectId),
      // A list that does not load only leaves the choice out: moving to QA still works in one step.
      this.tasksService.reviewers(this.projectId).catch(() => []),
    ]);
    this.reviewers.set(reviewers);
    this.allTasks.set(allTasks);
    this.hierarchy.set(hierarchy);
    this.canDelete.set(permissions.includes(TASK_DELETE));
    this.canWrite.set(permissions.includes(TASK_WRITE));
    this.permissions.set(permissions);
    this.permissionsRead.set(true);
  }

  /** Task and its change history together, so the history always reflects the action just taken (brief §17). */
  private async reload(): Promise<void> {
    const [task, history] = await Promise.all([
      this.tasksService.getById(this.projectId, this.taskId),
      this.auditService.listForProject(this.projectId, {
        entityType: 'Task',
        entityId: this.taskId,
        limit: HISTORY_LIMIT,
      }),
    ]);
    this.task.set(task);
    this.history.set(history);
  }

  /** Asks for the title to be normalized again, then watches: it is worked in the background. */
  async retryTitleNormalization(): Promise<void> {
    await this.runAction(async () => {
      await this.tasksService.normalizeTitle(this.projectId, this.taskId);
      void this.watchNormalization();
    }, 'No se pudo pedir la normalización del título.');
  }

  /** Looks again, a few times, until the title is no longer queued; stops when the page goes. */
  private async watchNormalization(): Promise<void> {
    for (let attempt = 0; attempt < NORMALIZATION_WATCH_ATTEMPTS; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, NORMALIZATION_WATCH_INTERVAL_MS));
      if (this.destroyed) {
        return;
      }
      try {
        await this.reload();
      } catch {
        return;
      }
      if (this.task()?.titleNormalization !== 'PENDING') {
        return;
      }
    }
  }

  async transition(status: TaskStatus): Promise<void> {
    // Only the move to QA can name a reviewer, and the choice is spent with it.
    const reviewerId = status === 'QA' ? this.selectedReviewerId() : null;
    const note = this.takesNote(status) ? this.moveNote().trim() : '';
    await this.runAction(async () => {
      await (note
        ? this.tasksService.transition(this.projectId, this.taskId, status, reviewerId, note)
        : this.tasksService.transition(this.projectId, this.taskId, status, reviewerId));
      this.selectedReviewerId.set(null);
      this.moveNote.set('');
    }, 'No se pudo cambiar el estado.');
  }

  async assign(): Promise<void> {
    const actorId = this.selectedAssigneeId();
    if (!actorId) {
      return;
    }
    await this.runAction(async () => {
      await this.tasksService.assign(this.projectId, this.taskId, actorId);
      this.selectedAssigneeId.set(null);
    }, 'No se pudo asignar la tarea.');
  }

  /** What a dependency is called: the task it is on, else the outside reference the Roadmap gave. */
  dependencyName(dependency: TaskDetailModel['dependencies'][number]): string {
    return dependency.dependsOnTask
      ? dependency.dependsOnTask.title
      : (dependency.rawExternalRef ?? '');
  }

  async removeDependency(dependencyId: string): Promise<void> {
    await this.runAction(
      () => this.tasksService.removeDependency(this.projectId, this.taskId, dependencyId),
      'No se pudo quitar la dependencia.',
    );
  }

  async addDependency(): Promise<void> {
    const dependsOnTaskId = this.selectedDependsOnId();
    if (!dependsOnTaskId) {
      return;
    }
    await this.runAction(async () => {
      await this.tasksService.addDependency(this.projectId, this.taskId, dependsOnTaskId);
      this.selectedDependsOnId.set(null);
    }, 'No se pudo añadir la dependencia.');
  }

  /**
   * One place for the buttons that change the task in place: a 403 (missing
   * permission), a 409 (someone else changed it first, including the locked
   * assignee of brief §7) or a 422 (the document could not be written) is
   * shown as what it is, and the task is reloaded either way so the screen
   * shows what is really there rather than what was attempted.
   */
  private async runAction(action: () => Promise<unknown>, fallback: string): Promise<void> {
    if (this.acting()) {
      return;
    }
    this.acting.set(true);
    this.actionError.set(null);
    try {
      await action();
    } catch (error) {
      this.actionError.set(describeHttpError(error, fallback));
    } finally {
      this.acting.set(false);
    }
    try {
      await this.reload();
    } catch {
      // The action's own message is the one that matters.
    }
  }

  startEditing(): void {
    this.formError.set(null);
    this.addingSubtask.set(false);
    this.editing.set(true);
  }

  startSubtask(): void {
    this.subtaskKey = newIdempotencyKey();
    this.formError.set(null);
    this.editing.set(false);
    this.addingSubtask.set(true);
  }

  async saveEdit(value: TaskFormValue): Promise<void> {
    await this.submitForm(async () => {
      await this.tasksService.update(this.projectId, this.taskId, toUpdateTaskInput(value));
      this.editing.set(false);
    });
  }

  async createSubtask(value: TaskFormValue): Promise<void> {
    await this.submitForm(async () => {
      await this.tasksService.create(this.projectId, toCreateTaskInput(value), this.subtaskKey);
      this.subtaskKey = newIdempotencyKey();
      this.addingSubtask.set(false);
    });
  }

  /** Brief §25: removes the task (after the inline confirmation) and returns to the board. */
  async deleteTask(): Promise<void> {
    if (this.deleting()) {
      return;
    }
    this.deleting.set(true);
    this.deleteError.set(null);
    try {
      await this.tasksService.remove(this.projectId, this.taskId);
      await this.router.navigate(['kanban'], {
        relativeTo: this.route.parent,
        queryParams: this.boardQuery(),
      });
    } catch (error) {
      this.deleteError.set(describeHttpError(error, 'No se pudo eliminar la tarea.'));
      this.confirmingDelete.set(false);
    } finally {
      this.deleting.set(false);
    }
  }

  private async submitForm(action: () => Promise<void>): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    this.formError.set(null);
    try {
      await action();
      await this.reload();
      this.allTasks.set(await this.tasksService.listForProject(this.projectId));
    } catch (error) {
      this.formError.set(describeHttpError(error, 'No se pudo guardar el cambio.'));
    } finally {
      this.saving.set(false);
    }
  }
}
