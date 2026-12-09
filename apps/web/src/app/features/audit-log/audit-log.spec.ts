import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditEvent, AuditService } from '../../core/audit.service.js';
import { HierarchyService } from '../../core/hierarchy.service.js';
import { ProjectContext } from '../../core/project-context.js';
import { AuditLog } from './audit-log.js';

function auditEvent(overrides: Partial<AuditEvent> = {}): AuditEvent {
  return {
    id: 'e1',
    projectId: 'p1',
    actorId: 'a1',
    entityType: 'Task',
    entityId: 't1',
    operation: 'UPDATE',
    previousValue: { title: 'Old title' },
    newValue: { title: 'New title' },
    origin: 'UI',
    occurredAt: '2026-09-15T10:00:00.000Z',
    actor: { id: 'a1', displayName: 'Ana García', kind: 'HUMAN' },
    ...overrides,
  };
}

describe('AuditLog', () => {
  let listForProject: ReturnType<typeof vi.fn>;
  let loadHierarchy: ReturnType<typeof vi.fn>;
  let loadRemoved: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    listForProject = vi.fn();
    loadHierarchy = vi.fn().mockResolvedValue({ phases: [], epics: [], templates: [] });
    loadRemoved = vi.fn().mockResolvedValue({ phases: [], epics: [] });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'projects/:projectId', children: [{ path: 'audit', component: AuditLog }] },
        ]),
        { provide: AuditService, useValue: { listForProject } },
        { provide: HierarchyService, useValue: { load: loadHierarchy, loadRemoved } },
        ProjectContext,
      ],
    });
  });

  async function render() {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/projects/p1/audit', AuditLog);
    await harness.fixture.whenStable();
    harness.detectChanges();
    return { harness, component, text: () => harness.routeNativeElement!.textContent ?? '' };
  }

  it('renders each event with its actor, origin, operation and field changes', async () => {
    listForProject.mockResolvedValue([
      auditEvent(),
      auditEvent({
        id: 'e2',
        entityType: 'SyncRun',
        operation: 'SYNC_RUN',
        origin: 'SYNC',
        actor: null,
        previousValue: null,
        newValue: { trigger: 'MANUAL' },
      }),
    ]);

    const { text } = await render();

    expect(listForProject).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ limit: 50, cursor: undefined }),
    );
    expect(text()).toContain('Ana García (Humano)');
    expect(text()).toContain('Título: Old title → New title');
    expect(text()).toContain('Sincronización');
    expect(text()).toContain('Disparador: — → Manual');
    expect(text()).not.toContain('Cargar más antiguos');
  });

  it('names who an assignment went to and says a sync and a conflict in Spanish (Roadmap BUG-30)', async () => {
    TestBed.inject(ProjectContext).actorNames.set(new Map([['actor-9', 'Codex']]));
    listForProject.mockResolvedValue([
      auditEvent({
        operation: 'ASSIGN',
        previousValue: { assigneeActorId: null },
        newValue: { assigneeActorId: 'actor-9' },
      }),
      auditEvent({
        id: 'e2',
        entityType: 'SyncRun',
        operation: 'SYNC_RUN',
        origin: 'SYNC',
        actor: null,
        previousValue: null,
        newValue: { trigger: 'MANUAL', status: 'SUCCESS', tasksCreated: 1, conflictsRaised: 0 },
      }),
      auditEvent({
        id: 'e3',
        operation: 'CONFLICT_RESOLVED',
        previousValue: { status: 'ASIGNADA' },
        newValue: {
          conflictId: 'c-1',
          strategy: 'KEEP_EXTERNAL',
          applied: { status: 'EN_DESARROLLO' },
        },
      }),
    ]);

    const { text } = await render();
    const shown = text().replace(/\s+/g, ' ');

    expect(shown).toContain('Responsable: — → Codex');
    expect(shown).toContain('Estado: — → Correcta');
    expect(shown).toContain('Tareas creadas: — → 1');
    expect(shown).toContain('Conflictos detectados: — → 0');
    expect(shown).toContain('Resolución: — → Se conservó el valor del documento');
    expect(shown).toContain('Aplicado: — → Estado: EN DESARROLLO');
    expect(shown).not.toContain('actor-9');
    expect(shown).not.toContain('c-1');
    expect(shown).not.toMatch(/Applied|Strategy|Conflict id|Tasks created/);
  });

  it('still names a phase the sync removed, from the removed ones (Roadmap GAP-78)', async () => {
    listForProject.mockResolvedValue([
      auditEvent({ previousValue: { phaseId: 'ph9' }, newValue: { phaseId: null } }),
    ]);
    loadRemoved.mockResolvedValue({ phases: [{ id: 'ph9', name: 'Old plan' }], epics: [] });
    const { text } = await render();

    expect(text()).toContain('Old plan');
  });

  it('shows an empty state when nothing matches', async () => {
    listForProject.mockResolvedValue([]);
    const { text } = await render();
    expect(text()).toContain('Ningún cambio registrado coincide con estos filtros.');
  });

  it('pages backwards from the last event shown, and starts over when a filter changes', async () => {
    const fullPage = Array.from({ length: 50 }, (_, i) => auditEvent({ id: `e${i}` }));
    listForProject
      .mockResolvedValueOnce(fullPage)
      .mockResolvedValueOnce([auditEvent({ id: 'older' })])
      .mockResolvedValueOnce([]);

    const { component, text } = await render();
    expect(text()).toContain('Cargar más antiguos');

    await component.loadOlder();
    expect(listForProject).toHaveBeenLastCalledWith(
      'p1',
      expect.objectContaining({ cursor: 'e49' }),
    );
    expect(component.events()).toHaveLength(51);
    expect(component.hasMore()).toBe(false);

    component.originFilter.set('SYNC');
    await component.onFilterChange();
    expect(listForProject).toHaveBeenLastCalledWith(
      'p1',
      expect.objectContaining({ origin: 'SYNC', cursor: undefined }),
    );
    expect(component.events()).toHaveLength(0);
  });
});
