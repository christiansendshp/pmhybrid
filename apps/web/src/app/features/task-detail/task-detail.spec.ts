import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditEvent, AuditService } from '../../core/audit.service.js';
import { BoardMemory } from '../../core/board-query.js';
import { HierarchyService, ProjectHierarchy } from '../../core/hierarchy.service.js';
import { ProjectContext } from '../../core/project-context.js';
import { ProjectMembers } from '../../core/project-members.js';
import { Project, ProjectsService } from '../../core/projects.service.js';
import { TaskDetail as TaskDetailModel, TasksService } from '../../core/tasks.service.js';
import { TaskFormValue } from '../../shared/task-form/task-form.js';
import { TaskDetail } from './task-detail.js';

function taskDetail(overrides: Partial<TaskDetailModel> = {}): TaskDetailModel {
  return {
    id: 't1',
    projectId: 'p1',
    externalId: 'PMH-1',
    title: 'Build API',
    description: null,
    status: 'ASIGNADA',
    phaseId: null,
    epicId: null,
    templateId: null,
    parentTaskId: null,
    assigneeActorId: null,
    priority: null,
    entryType: null,
    progressPercent: null,
    acceptanceCriteria: 'Endpoints documented',
    startDate: null,
    estimatedDate: null,
    dueDate: null,
    completedAt: null,
    statusChangedAt: '2026-10-01T10:00:00.000Z',
    instantClose: false,
    rowGone: false,
    ledgerStage: null,
    ledgerNote: null,
    reviewerActorId: null,
    reviewRequestedAt: null,
    roadmapTable: 'ACTIVE',
    blockedReason: null,
    blockedSince: null,
    neededDecision: null,
    createdAt: '2026-09-15T09:00:00.000Z',
    updatedAt: '2026-09-15T09:00:00.000Z',
    computedProgress: 0,
    subtasks: [],
    dependencies: [],
    assignments: [],
    assignee: null,
    reviewer: null,
    agentLogEvents: [],
    ...overrides,
  };
}

const HIERARCHY: ProjectHierarchy = {
  phases: [
    { id: 'ph1', projectId: 'p1', name: 'Build', order: 1, description: null, status: null },
  ],
  epics: [
    {
      id: 'ep1',
      projectId: 'p1',
      phaseId: 'ph1',
      name: 'Public API',
      order: 1,
      description: null,
      status: null,
    },
  ],
  templates: [],
};

const FORM_VALUE: TaskFormValue = {
  title: 'Build API v2',
  acceptanceCriteria: 'Endpoints documented',
  description: null,
  priority: null,
  progressPercent: 20,
  startDate: null,
  estimatedDate: null,
  dueDate: null,
};

const statusChange: AuditEvent = {
  id: 'e1',
  projectId: 'p1',
  actorId: 'a1',
  entityType: 'Task',
  entityId: 't1',
  operation: 'STATUS_CHANGE',
  previousValue: { status: 'PENDIENTE' },
  newValue: { status: 'ASIGNADA' },
  origin: 'UI',
  occurredAt: '2026-09-15T10:00:00.000Z',
  actor: { id: 'a1', displayName: 'Demo Human', kind: 'HUMAN' },
};

@Component({ template: '<p>Board</p>' })
class BoardStub {}

describe('TaskDetail — details, editing, removal, history and agent activity (brief §6, §17, §25)', () => {
  let getById: ReturnType<typeof vi.fn>;
  let transition: ReturnType<typeof vi.fn>;
  let update: ReturnType<typeof vi.fn>;
  let create: ReturnType<typeof vi.fn>;
  let remove: ReturnType<typeof vi.fn>;
  let removeDependency: ReturnType<typeof vi.fn>;
  let normalizeTitle: ReturnType<typeof vi.fn>;
  let myPermissions: ReturnType<typeof vi.fn>;
  let listAudit: ReturnType<typeof vi.fn>;
  let listForProject: ReturnType<typeof vi.fn>;
  let reviewers: ReturnType<typeof vi.fn>;
  let listComments: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getById = vi.fn();
    transition = vi.fn().mockResolvedValue({});
    update = vi.fn().mockResolvedValue({});
    create = vi.fn().mockResolvedValue({});
    remove = vi.fn().mockResolvedValue({});
    removeDependency = vi.fn().mockResolvedValue({});
    normalizeTitle = vi.fn().mockResolvedValue({ queued: true, processing: true });
    myPermissions = vi
      .fn()
      .mockResolvedValue([
        'task.delete',
        'task.write',
        'task.assign',
        'task.status.transition',
        'task.qa.approve',
        'task.qa.reject',
        'task.reopen',
        'task.reassign.locked',
      ]);
    listAudit = vi.fn();
    listForProject = vi.fn().mockResolvedValue([]);
    reviewers = vi.fn().mockResolvedValue([]);
    listComments = vi.fn().mockResolvedValue([]);
    TestBed.configureTestingModule({
      providers: [
        ProjectContext,
        ProjectMembers,
        provideRouter([
          {
            path: 'projects/:projectId',
            children: [
              { path: 'tasks/:taskId', component: TaskDetail },
              { path: 'kanban', component: BoardStub },
            ],
          },
        ]),
        {
          provide: TasksService,
          useValue: {
            listComments,
            getById,
            transition,
            update,
            create,
            remove,
            removeDependency,
            normalizeTitle,
            listForProject,
            reviewers,
          },
        },
        {
          provide: ProjectsService,
          useValue: { listMembers: vi.fn().mockResolvedValue([]), myPermissions },
        },
        { provide: AuditService, useValue: { listForProject: listAudit } },
        { provide: HierarchyService, useValue: { load: vi.fn().mockResolvedValue(HIERARCHY) } },
      ],
    });
  });

  async function render() {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/projects/p1/tasks/t1', TaskDetail);
    await harness.fixture.whenStable();
    // Let the load that follows the task (members, tasks, hierarchy) settle too.
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return { harness, component, text: () => harness.routeNativeElement!.textContent ?? '' };
  }

  it("shows the agent's Agentslog activity and the task's own change history", async () => {
    getById.mockResolvedValue(
      taskDetail({
        agentLogEvents: [
          {
            id: 'l1',
            agentName: 'Codex',
            statusWord: 'IN_PROGRESS',
            summary: 'Started the API',
            timestampFromLog: '2026-09-15T10:00:00.000Z',
            createdAt: '2026-09-15T10:01:00.000Z',
          },
        ],
      }),
    );
    listAudit.mockResolvedValue([statusChange]);

    const { text } = await render();

    expect(listAudit).toHaveBeenCalledWith('p1', {
      entityType: 'Task',
      entityId: 't1',
      limit: 50,
    });
    expect(text()).toContain('Codex');
    expect(text()).toContain('En curso — Started the API');
    expect(text()).toContain('Demo Human — Cambio de estado (Aplicación)');
    expect(text()).toContain('Estado: PENDIENTE → ASIGNADA');
  });

  it("shows the task's comments (Roadmap GAP-68)", async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    listComments.mockResolvedValue([
      {
        id: 'c1',
        taskId: 't1',
        authorActorId: 'a1',
        body: 'The contract changed',
        createdAt: '2026-10-05T12:30:00.000Z',
        author: { id: 'a1', displayName: 'Demo Human', kind: 'HUMAN' },
      },
    ]);

    const { text } = await render();

    expect(text()).toContain('The contract changed');
  });

  it('shows why a blocked task is blocked, and what it waits for, as visible text (Roadmap UX-03c1)', async () => {
    getById.mockResolvedValue(
      taskDetail({
        roadmapTable: 'BLOCKED',
        blockedReason: 'BLOQUEO - waiting for the schema review',
        neededDecision: 'Sign-off from legal',
      }),
    );
    listAudit.mockResolvedValue([]);

    const { harness, text } = await render();
    const callout = harness.routeNativeElement!.querySelector('.callout--blocked');

    expect(callout?.getAttribute('role')).toBe('status');
    expect(callout?.textContent).toContain('Tarea bloqueada');
    expect(callout?.textContent).toContain('waiting for the schema review');
    expect(callout?.textContent).toContain('Necesita: Sign-off from legal');
    expect(text()).toContain('Ubicación');
    expect(text()).not.toContain('Depende de Fase');
  });

  it('says when the task was closed within minutes of starting, with the threshold of the project (Roadmap TASK-12)', async () => {
    TestBed.inject(ProjectContext).project.set({ instantCloseMinutes: 15 } as Project);
    getById.mockResolvedValue(taskDetail({ instantClose: true }));
    listAudit.mockResolvedValue([]);

    const { harness } = await render();
    const note = harness.routeNativeElement!.querySelector('.instant-close');

    expect(note?.textContent).toContain('Cierre inmediato');
    expect(note?.textContent?.replace(/\s+/g, ' ')).toContain('menos de 15 minutos');
    expect(note?.textContent).toContain('no cambia nada de la tarea');
  });

  it('shows the reviewer and since when, and how long the task has been in its stage (Roadmap SUBTASK-09.3, TASK-13)', async () => {
    getById.mockResolvedValue(
      taskDetail({
        status: 'QA',
        statusChangedAt: new Date(Date.now() - 3 * 60 * 60 * 1000 - 60_000).toISOString(),
        reviewerActorId: 'ana',
        reviewRequestedAt: '2026-10-13T10:00:00.000Z',
        reviewer: { id: 'ana', displayName: 'Ana García', kind: 'HUMAN' },
      }),
    );
    listAudit.mockResolvedValue([]);

    const { text } = await render();

    expect(text().replace(/\s+/g, ' ')).toContain('Estado: QA (en QA hace 3 h)');
    expect(text()).toContain('Revisor');
    expect(text().replace(/\s+/g, ' ')).toContain('Ana García (Humano)');
    expect(text()).toContain('pedido el');
  });

  it('offers the members who may approve as reviewer for the move to QA, and sends the one chosen with it (Roadmap SUBTASK-09.3)', async () => {
    getById.mockResolvedValue(taskDetail({ status: 'EN_DESARROLLO' }));
    listAudit.mockResolvedValue([]);
    reviewers.mockResolvedValue([{ id: 'ana', displayName: 'Ana García', kind: 'HUMAN' }]);

    const { component, harness } = await render();
    const picker = harness.routeNativeElement!.querySelector(
      'mat-select[aria-label="Revisor (opcional) al pasar a QA"]',
    );
    expect(picker).not.toBeNull();
    expect(component.reviewers()).toEqual([
      { id: 'ana', displayName: 'Ana García', kind: 'HUMAN' },
    ]);

    component.selectedReviewerId.set('ana');
    await component.transition('QA');

    expect(transition).toHaveBeenCalledWith('p1', 't1', 'QA', 'ana');
    // The choice is spent with the move.
    expect(component.selectedReviewerId()).toBeNull();
  });

  it('moves to QA in one step when nobody is chosen, and never sends a reviewer with another move (Roadmap SUBTASK-09.3)', async () => {
    getById.mockResolvedValue(taskDetail({ status: 'EN_DESARROLLO' }));
    listAudit.mockResolvedValue([]);
    reviewers.mockResolvedValue([{ id: 'ana', displayName: 'Ana García', kind: 'HUMAN' }]);

    const { component } = await render();
    await component.transition('QA');
    component.selectedReviewerId.set('ana');
    await component.transition('ASIGNADA');

    expect(transition).toHaveBeenNthCalledWith(1, 'p1', 't1', 'QA', null);
    expect(transition).toHaveBeenNthCalledWith(2, 'p1', 't1', 'ASIGNADA', null);
  });

  it('leaves the choice out when the list of reviewers does not load, and still moves the task (Roadmap SUBTASK-09.3)', async () => {
    getById.mockResolvedValue(taskDetail({ status: 'EN_DESARROLLO' }));
    listAudit.mockResolvedValue([]);
    reviewers.mockRejectedValue(new Error('boom'));

    const { component, harness } = await render();

    expect(component.reviewers()).toEqual([]);
    expect(
      harness.routeNativeElement!.querySelector('mat-select[aria-label^="Revisor"]'),
    ).toBeNull();
    await component.transition('QA');
    expect(transition).toHaveBeenCalledWith('p1', 't1', 'QA', null);
  });

  describe('the note that goes with a handoff to QA and its answer (Roadmap TASK-28)', () => {
    const noteField = (root: HTMLElement) =>
      root.querySelector<HTMLTextAreaElement>(
        'textarea[aria-label="Nota para el registro (opcional)"]',
      );

    it('offers a note where a move to QA is possible, sends it with the move, and spends it', async () => {
      getById.mockResolvedValue(taskDetail({ status: 'EN_DESARROLLO' }));
      listAudit.mockResolvedValue([]);
      const { component, harness } = await render();
      expect(noteField(harness.routeNativeElement!)).not.toBeNull();

      component.moveNote.set('  importer done  ');
      await component.transition('QA');

      expect(transition).toHaveBeenCalledWith('p1', 't1', 'QA', null, 'importer done');
      expect(component.moveNote()).toBe('');
    });

    it('sends the note with a return from QA and with an approval', async () => {
      getById.mockResolvedValue(taskDetail({ status: 'QA' }));
      listAudit.mockResolvedValue([]);
      const { component, harness } = await render();
      expect(noteField(harness.routeNativeElement!)).not.toBeNull();

      component.moveNote.set('missing the empty case');
      await component.transition('EN_DESARROLLO');
      component.moveNote.set('checked it');
      await component.transition('TERMINADA');

      expect(transition).toHaveBeenNthCalledWith(
        1,
        'p1',
        't1',
        'EN_DESARROLLO',
        null,
        'missing the empty case',
      );
      expect(transition).toHaveBeenNthCalledWith(2, 'p1', 't1', 'TERMINADA', null, 'checked it');
    });

    it('moves without a note argument when nothing was written', async () => {
      getById.mockResolvedValue(taskDetail({ status: 'EN_DESARROLLO' }));
      listAudit.mockResolvedValue([]);
      const { component } = await render();

      component.moveNote.set('   ');
      await component.transition('QA');

      expect(transition).toHaveBeenCalledWith('p1', 't1', 'QA', null);
    });

    it('never sends a note with a move that is neither the handoff nor its answer', async () => {
      getById.mockResolvedValue(taskDetail({ status: 'EN_DESARROLLO' }));
      listAudit.mockResolvedValue([]);
      const { component } = await render();

      component.moveNote.set('left over');
      await component.transition('ASIGNADA');

      expect(transition).toHaveBeenCalledWith('p1', 't1', 'ASIGNADA', null);
    });

    it('shows no note field where no move takes one', async () => {
      getById.mockResolvedValue(taskDetail({ status: 'ASIGNADA' }));
      listAudit.mockResolvedValue([]);
      const { harness } = await render();

      expect(noteField(harness.routeNativeElement!)).toBeNull();
    });
  });

  describe('how long the task has been blocked (Roadmap TASK-31)', () => {
    it('says how long ago and since which day, in the callout of a blocked task', async () => {
      const since = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      getById.mockResolvedValue(
        taskDetail({
          roadmapTable: 'BLOCKED',
          blockedReason: 'Waiting for legal',
          blockedSince: since.toISOString(),
        }),
      );
      listAudit.mockResolvedValue([]);

      const { harness } = await render();
      const callout = (
        harness.routeNativeElement!.querySelector('.callout--blocked')?.textContent ?? ''
      ).replace(/\s+/g, ' ');

      expect(callout).toContain('Tarea bloqueada');
      expect(callout).toContain('hace 2 d · desde el');
      expect(callout).toContain('Waiting for legal');
    });

    it('says nothing about time when the task does not say since when', async () => {
      getById.mockResolvedValue(
        taskDetail({ roadmapTable: 'BLOCKED', blockedReason: 'Waiting', blockedSince: null }),
      );
      listAudit.mockResolvedValue([]);

      const { harness } = await render();

      expect(
        harness.routeNativeElement!.querySelector('.callout--blocked')?.textContent,
      ).not.toContain('desde el');
    });
  });

  it('says both stages when the ledger and the board disagree about the task (Roadmap TASK-14)', async () => {
    getById.mockResolvedValue(taskDetail({ status: 'EN_DESARROLLO', ledgerStage: 'QA' }));
    listAudit.mockResolvedValue([]);

    const { harness } = await render();
    const note = harness.routeNativeElement!.querySelector('.ledger-note');

    expect(note?.textContent).toContain('Registro: QA · PM Hub: EN DESARROLLO');
    expect(note?.textContent).toContain('no cambia nada de la tarea');
  });

  it('says nothing when the ledger agrees with the board or says nothing of the stage (Roadmap TASK-14)', async () => {
    getById.mockResolvedValue(taskDetail({ status: 'QA', ledgerStage: 'EN_DESARROLLO' }));
    listAudit.mockResolvedValue([]);

    const { harness } = await render();

    expect(harness.routeNativeElement!.querySelector('.ledger-note')).toBeNull();
  });

  it('says on the page of a task whose row left the Roadmap what happened and where it is decided (Roadmap GAP-47)', async () => {
    getById.mockResolvedValue(taskDetail({ rowGone: true }));
    listAudit.mockResolvedValue([]);

    const { harness } = await render();

    const text = (harness.routeNativeElement!.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('Sin fila en el Roadmap');
    expect(text).toContain('restaurar la fila');
  });

  it('says nothing about a missing row for a task that has its row', async () => {
    getById.mockResolvedValue(taskDetail({ rowGone: false }));
    listAudit.mockResolvedValue([]);

    const { harness } = await render();

    expect(harness.routeNativeElement!.textContent).not.toContain('Sin fila en el Roadmap');
  });

  it('says nothing about an instant close for a task that was not closed that way (Roadmap TASK-12)', async () => {
    getById.mockResolvedValue(taskDetail({ instantClose: false }));
    listAudit.mockResolvedValue([]);

    const { harness } = await render();

    expect(harness.routeNativeElement!.querySelector('.instant-close')).toBeNull();
  });

  it('shows no block callout for a task that is not blocked', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);

    const { harness } = await render();

    expect(harness.routeNativeElement!.querySelector('.callout--blocked')).toBeNull();
  });

  it('has a breadcrumb back to the board and, for a subtask, to its parent', async () => {
    getById.mockResolvedValue(taskDetail({ parentTaskId: 'parent-1' }));
    listAudit.mockResolvedValue([]);
    listForProject.mockResolvedValue([{ ...taskDetail(), id: 'parent-1', title: 'The parent' }]);

    const { harness } = await render();
    const crumbs = harness.routeNativeElement!.querySelector('nav.breadcrumb')!;

    expect(crumbs.getAttribute('aria-label')).toBe('Ruta de navegación');
    expect(Array.from(crumbs.querySelectorAll('a')).map((a) => a.textContent?.trim())).toEqual([
      'Tablero',
      'The parent',
    ]);
    expect(crumbs.querySelector('[aria-current="page"]')?.textContent).toBe('PMH-1');
  });

  it('goes back to the board with the filters it was left with (Roadmap UX-02b)', async () => {
    TestBed.inject(BoardMemory).remember('p1', { q: 'sync', priority: 'HIGH' });
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);

    const { harness } = await render();
    const crumb = harness.routeNativeElement!.querySelector('nav.breadcrumb a')!;

    expect(crumb.getAttribute('href')).toBe('/projects/p1/kanban?q=sync&priority=HIGH');
  });

  it('goes back to a plain board when none was filtered (Roadmap UX-02b)', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);

    const { harness } = await render();
    const crumb = harness.routeNativeElement!.querySelector('nav.breadcrumb a')!;

    expect(crumb.getAttribute('href')).toBe('/projects/p1/kanban');
  });

  it('shows empty states before anything has happened', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);

    const { text } = await render();

    expect(text()).toContain('Todavía no hay entradas de Agentslog para esta tarea.');
    expect(text()).toContain('Todavía no hay cambios registrados.');
  });

  it('shows every task field, including where it sits in the hierarchy', async () => {
    getById.mockResolvedValue(
      taskDetail({
        priority: 'HIGH',
        phaseId: 'ph1',
        epicId: 'ep1',
        dueDate: '2026-10-10T00:00:00.000Z',
        description: 'Public endpoints only',
      }),
    );
    listAudit.mockResolvedValue([]);

    const { text: rawText } = await render();
    // Template line breaks between the placement entries collapse to single spaces.
    const text = () => rawText().replace(/\s+/g, ' ');

    expect(text()).toContain('PMH-1');
    expect(text()).toContain('Endpoints documented');
    expect(text()).toContain('Alta');
    expect(text()).toContain('Fase: Build · Épica: Public API');
    expect(text()).toContain('10 Oct 2026');
    expect(text()).toContain('Public endpoints only');
  });

  it('shows when a task was completed, and nothing for one that is not (Roadmap GAP-36d)', async () => {
    getById.mockResolvedValue(taskDetail({ completedAt: '2026-09-21T12:00:00.000Z' }));
    listAudit.mockResolvedValue([]);
    const done = await render();
    expect(done.text()).toContain('Completada');
    expect(done.text()).toContain('21 Sep 2026');
  });

  it('has no completion date to show while the task is open (Roadmap GAP-36d)', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    const { text } = await render();
    expect(text()).not.toContain('Completada');
  });

  it('says what kind of entry the task is when its Roadmap entry says so (Roadmap GAP-35c)', async () => {
    getById.mockResolvedValue(taskDetail({ entryType: 'DECISION' }));
    listAudit.mockResolvedValue([]);
    const { text } = await render();
    expect(text()).toContain('Tipo');
    expect(text()).toContain('Decisión');
  });

  it('shows no type for a task from a table, which has none (Roadmap GAP-35c)', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    const { text } = await render();
    expect(text()).not.toContain('Tipo');
  });

  it('removes the task after confirming and returns to the board', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    const { harness, component, text } = await render();

    expect(text()).toContain('Quitar tarea');
    component.confirmingDelete.set(true);
    harness.detectChanges();
    expect(text()).toContain('¿Quitarla del tablero y del Roadmap?');

    await component.deleteTask();

    expect(remove).toHaveBeenCalledWith('p1', 't1');
    expect(TestBed.inject(Router).url).toBe('/projects/p1/kanban');
  });

  it('offers no removal without task.delete, and stays on the task when removal fails', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    myPermissions.mockResolvedValue([]);
    const { component, text } = await render();

    expect(component.canDelete()).toBe(false);
    expect(text()).not.toContain('Quitar tarea');

    remove.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 403, error: { message: 'Missing permission: task.delete' } }),
    );
    await component.deleteTask();

    expect(component.deleteError()).toBeTruthy();
    expect(TestBed.inject(Router).url).toBe('/projects/p1/tasks/t1');
  });

  it('offers edit, subtask and dependency controls only with task.write (Roadmap SECURITY-02)', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);

    const writer = await render();
    expect(writer.component.canWrite()).toBe(true);
    expect(writer.text()).toContain('Editar tarea');
    expect(writer.text()).toContain('Agregar subtarea');
    expect(writer.text()).toContain('Agregar dependencia');
  });

  it('shows a member without task.write the task read-only', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    myPermissions.mockResolvedValue([]);

    const reader = await render();
    expect(reader.component.canWrite()).toBe(false);
    expect(reader.text()).not.toContain('Editar tarea');
    expect(reader.text()).not.toContain('Agregar subtarea');
    expect(reader.text()).not.toContain('Agregar dependencia');
  });

  it('reloads the history after an action, so it reflects the change just made', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    const { component } = await render();

    await component.transition('EN_DESARROLLO');

    expect(transition).toHaveBeenCalledWith('p1', 't1', 'EN_DESARROLLO', null);
    expect(listAudit).toHaveBeenCalledTimes(2);
  });

  it('shows why a move did not happen, and reloads so the screen shows what is really there (Roadmap UX-01)', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    transition.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { message: 'The task changed while you were working on it' },
      }),
    );
    const { component, harness, text } = await render();

    await component.transition('EN_DESARROLLO');
    harness.detectChanges();

    expect(component.actionError()).toBe('The task changed while you were working on it');
    expect(text()).toContain('The task changed while you were working on it');
    expect(getById).toHaveBeenCalledTimes(2);
    expect(component.acting()).toBe(false);
  });

  it('falls back to a plain message when the failure carries none', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    transition.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const { component } = await render();

    await component.transition('EN_DESARROLLO');

    expect(component.actionError()).toBe('No se pudo cambiar el estado.');
  });

  describe('the moves and the assignment the role can make (Roadmap BUG-25)', () => {
    const buttons = (harness: { routeNativeElement: HTMLElement | null }) =>
      Array.from(harness.routeNativeElement!.querySelectorAll('button')).map((b) =>
        (b.textContent ?? '').trim(),
      );

    it('offers a VIEWER no move and no assignment, and says so', async () => {
      myPermissions.mockResolvedValue([]);
      getById.mockResolvedValue(taskDetail({ status: 'QA' } as Partial<TaskDetailModel>));
      listAudit.mockResolvedValue([]);
      const { harness, text } = await render();

      expect(buttons(harness)).not.toContain('TERMINADA');
      expect(buttons(harness)).not.toContain('EN DESARROLLO');
      expect(
        harness.routeNativeElement!.querySelector('mat-select[aria-label="Asignar a"]'),
      ).toBeNull();
      expect(text()).toContain('Tu rol en este proyecto no puede cambiar el estado de esta tarea.');
    });

    it('offers a DEVELOPER no approval nor return of a task in QA', async () => {
      myPermissions.mockResolvedValue(['task.write', 'task.assign', 'task.status.transition']);
      getById.mockResolvedValue(taskDetail({ status: 'QA' } as Partial<TaskDetailModel>));
      listAudit.mockResolvedValue([]);
      const { harness } = await render();

      expect(buttons(harness)).not.toContain('TERMINADA');
      expect(buttons(harness)).not.toContain('EN DESARROLLO');
      expect(
        harness.routeNativeElement!.querySelector('mat-select[aria-label="Asignar a"]'),
      ).not.toBeNull();
    });

    it('offers the reassignment of a task in development only with task.reassign.locked', async () => {
      myPermissions.mockResolvedValue(['task.write', 'task.assign', 'task.status.transition']);
      getById.mockResolvedValue(
        taskDetail({
          status: 'EN_DESARROLLO',
          assignee: { id: 'a1', displayName: 'Codex', kind: 'AI_AGENT' },
        } as Partial<TaskDetailModel>),
      );
      listAudit.mockResolvedValue([]);
      const { harness, component } = await render();

      expect(component.canChangeAssignee()).toBe(false);
      expect(
        harness.routeNativeElement!.querySelector('mat-select[aria-label="Asignar a"]'),
      ).toBeNull();
      expect(buttons(harness)).toContain('QA');
    });
  });

  it('says the assignee is fixed while the task is in development (Roadmap UX-01)', async () => {
    getById.mockResolvedValue(
      taskDetail({
        status: 'EN_DESARROLLO',
        assignee: { id: 'a1', displayName: 'Codex', kind: 'AI_AGENT' },
      } as Partial<TaskDetailModel>),
    );
    listAudit.mockResolvedValue([]);
    const { text } = await render();

    expect(text()).toContain('Asignación fija');
    expect(text()).toContain('requiere un');
  });

  it('says so when the task does not exist, instead of rendering a blank page', async () => {
    getById.mockRejectedValue(new HttpErrorResponse({ status: 404 }));
    listAudit.mockResolvedValue([]);
    const { component, text } = await render();

    expect(component.notFound()).toBe(true);
    expect(text()).toContain('Esta tarea no existe');
    expect(text()).toContain('Volver al tablero');
  });

  it('reports any other failure to load the task', async () => {
    getById.mockRejectedValue(
      new HttpErrorResponse({ status: 500, error: { message: 'Something broke' } }),
    );
    listAudit.mockResolvedValue([]);
    const { component, text } = await render();

    expect(component.notFound()).toBe(false);
    expect(text()).toContain('Something broke');
  });

  it('saves an edit through the task form and reloads the task and its history', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    const { component } = await render();

    component.startEditing();
    await component.saveEdit(FORM_VALUE);

    expect(update).toHaveBeenCalledWith('p1', 't1', {
      title: 'Build API v2',
      acceptanceCriteria: 'Endpoints documented',
      description: null,
      priority: null,
      progressPercent: 20,
      startDate: null,
      estimatedDate: null,
      dueDate: null,
    });
    expect(component.editing()).toBe(false);
    expect(getById).toHaveBeenCalledTimes(2);
    expect(listAudit).toHaveBeenCalledTimes(2);
  });

  it('adds a subtask with its acceptance criteria, and keeps the form open with the reason when saving fails', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    const { component } = await render();

    component.startSubtask();
    await component.createSubtask({ ...FORM_VALUE, title: 'Write docs', parentTaskId: 't1' });
    expect(create).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({
        title: 'Write docs',
        acceptanceCriteria: 'Endpoints documented',
        parentTaskId: 't1',
      }),
      expect.any(String),
    );
    expect(component.addingSubtask()).toBe(false);

    create.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: { message: 'parentTaskId would create a cycle' },
      }),
    );
    component.startSubtask();
    await component.createSubtask({ ...FORM_VALUE, parentTaskId: 't1' });
    expect(component.addingSubtask()).toBe(true);
    expect(component.formError()).toBeTruthy();
  });

  it('retries a failed subtask with the same idempotency key, and gives the next form a new one (Roadmap BUG-07b)', async () => {
    getById.mockResolvedValue(taskDetail());
    listAudit.mockResolvedValue([]);
    const { component } = await render();
    const keys = () => create.mock.calls.map((call) => call[2] as string);

    component.startSubtask();
    create.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await component.createSubtask({ ...FORM_VALUE, parentTaskId: 't1' });
    await component.createSubtask({ ...FORM_VALUE, parentTaskId: 't1' });
    expect(keys()).toHaveLength(2);
    expect(keys()[0]).toBe(keys()[1]);

    component.startSubtask();
    await component.createSubtask({ ...FORM_VALUE, parentTaskId: 't1' });
    expect(keys()[2]).not.toBe(keys()[0]);
  });

  describe('dependencies (Roadmap IMPROVEMENT-01d2)', () => {
    const dependency = (
      id: string,
      taskId: string | null,
      title: string,
      ref: string | null = null,
    ) => ({
      id,
      dependsOnTaskId: taskId,
      rawExternalRef: ref,
      dependsOnTask: taskId ? { id: taskId, title, status: 'PENDIENTE' as const } : null,
    });

    it('takes a dependency off when asked, and reloads the task', async () => {
      getById.mockResolvedValue(
        taskDetail({ dependencies: [dependency('d1', 't2', 'The prerequisite')] }),
      );
      listAudit.mockResolvedValue([]);
      const { harness, component } = await render();
      const button =
        harness.routeNativeElement!.querySelector<HTMLButtonElement>('.dependency__remove')!;

      expect(button.getAttribute('aria-label')).toBe('Quitar la dependencia de The prerequisite');
      button.click();
      await harness.fixture.whenStable();

      expect(removeDependency).toHaveBeenCalledWith('p1', 't1', 'd1');
      expect(getById).toHaveBeenCalledTimes(2);
      expect(component.actionError()).toBeNull();
    });

    it('names a dependency on something outside the project by its reference', async () => {
      getById.mockResolvedValue(
        taskDetail({ dependencies: [dependency('d2', null, '', 'EXT-9')] }),
      );
      listAudit.mockResolvedValue([]);

      const { harness } = await render();

      const button = harness.routeNativeElement!.querySelector('.dependency__remove')!;
      expect(button.getAttribute('aria-label')).toBe('Quitar la dependencia de EXT-9');
    });

    it('offers no button to a member who cannot write tasks', async () => {
      myPermissions.mockResolvedValue([]);
      getById.mockResolvedValue(
        taskDetail({ dependencies: [dependency('d1', 't2', 'The prerequisite')] }),
      );
      listAudit.mockResolvedValue([]);

      const { harness, text } = await render();

      expect(harness.routeNativeElement!.querySelector('.dependency__remove')).toBeNull();
      expect(text()).toContain('The prerequisite');
    });

    it('says why a dependency was not taken off', async () => {
      getById.mockResolvedValue(
        taskDetail({ dependencies: [dependency('d1', 't2', 'The prerequisite')] }),
      );
      listAudit.mockResolvedValue([]);
      removeDependency.mockRejectedValueOnce(
        new HttpErrorResponse({ status: 404, error: { message: 'Dependency not found' } }),
      );
      const { component } = await render();

      await component.removeDependency('d1');

      expect(component.actionError()).toBe('La dependencia no existe.');
    });

    it('does not offer the picker a task this one already depends on', async () => {
      getById.mockResolvedValue(
        taskDetail({ dependencies: [dependency('d1', 't2', 'Already a prerequisite')] }),
      );
      listAudit.mockResolvedValue([]);
      listForProject.mockResolvedValue([
        { ...taskDetail(), id: 't1', title: 'This one' },
        { ...taskDetail(), id: 't2', title: 'Already a prerequisite' },
        { ...taskDetail(), id: 't3', title: 'Free to pick' },
      ]);

      const { component } = await render();

      expect(component.otherTasks().map((task) => task.title)).toEqual(['Free to pick']);
    });
  });

  describe('title normalization (Roadmap GAP-39e)', () => {
    const LONG =
      'Implementar sistema automático de validación y conciliación de novedades de asistencia';

    it('shows nothing about it for a title that was never long', async () => {
      getById.mockResolvedValue(taskDetail());
      listAudit.mockResolvedValue([]);

      const { text } = await render();

      expect(text()).not.toContain('Título original');
      expect(text()).not.toContain('resumir el título');
      expect(text()).not.toContain('en cola');
    });

    it('shows the title the Roadmap holds, and when it was summarized', async () => {
      getById.mockResolvedValue(
        taskDetail({
          title: 'Validar y conciliar novedades de asistencia',
          originalTitle: LONG,
          titleNormalization: 'DONE',
          titleNormalizedAt: '2026-10-05T12:00:00.000Z',
          description: 'Implementar un sistema automático que permita validar y conciliar.',
        }),
      );
      listAudit.mockResolvedValue([]);

      const { text } = await render();

      expect(text()).toContain('Título original');
      expect(text()).toContain(LONG);
      expect(text()).toContain('el del Roadmap.md, resumido el 5 Oct 2026');
      expect(text()).toContain('Implementar un sistema automático');
    });

    it('says the title is queued, without offering a retry', async () => {
      getById.mockResolvedValue(taskDetail({ title: LONG, titleNormalization: 'PENDING' }));
      listAudit.mockResolvedValue([]);

      const { text } = await render();

      expect(text()).toContain('en cola para resumirse con IA');
      expect(text()).not.toContain('Reintentar');
    });

    it('says why it failed and offers a retry to whoever may write the task', async () => {
      getById.mockResolvedValue(
        taskDetail({
          title: LONG,
          titleNormalization: 'FAILED',
          titleNormalizationError: 'Anthropic answered 401: invalid x-api-key',
        }),
      );
      listAudit.mockResolvedValue([]);

      const { text } = await render();

      expect(text()).toContain('No se pudo resumir el título con IA.');
      expect(text()).toContain('Anthropic answered 401: invalid x-api-key');
      expect(text()).toContain('La tarea conserva su título original.');
      expect(text()).toContain('Reintentar');
    });

    it('offers no retry without task.write', async () => {
      myPermissions.mockResolvedValue(['task.delete']);
      getById.mockResolvedValue(taskDetail({ title: LONG, titleNormalization: 'FAILED' }));
      listAudit.mockResolvedValue([]);

      const { text } = await render();

      expect(text()).toContain('No se pudo resumir el título con IA.');
      expect(text()).not.toContain('Reintentar');
    });

    it('asks again, then looks until the title is no longer queued', async () => {
      getById.mockResolvedValue(
        taskDetail({ title: LONG, titleNormalization: 'FAILED', titleNormalizationError: 'x' }),
      );
      listAudit.mockResolvedValue([]);
      const { component, harness, text } = await render();
      vi.useFakeTimers();
      try {
        getById.mockResolvedValue(taskDetail({ title: LONG, titleNormalization: 'PENDING' }));

        await component.retryTitleNormalization();
        harness.detectChanges();

        expect(normalizeTitle).toHaveBeenCalledWith('p1', 't1');
        expect(text()).toContain('en cola para resumirse con IA');

        getById.mockResolvedValue(
          taskDetail({
            title: 'Validar y conciliar novedades',
            originalTitle: LONG,
            titleNormalization: 'DONE',
          }),
        );
        await vi.advanceTimersByTimeAsync(2000);
        harness.detectChanges();

        expect(text()).toContain('Título original');
        expect(text()).not.toContain('en cola');
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
