import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Actor, ActorsService } from '../../core/actors.service.js';
import { AuthService } from '../../core/auth.service.js';
import { ProjectContext } from '../../core/project-context.js';
import { Project, ProjectMember, ProjectsService } from '../../core/projects.service.js';
import { Role, RoleAssignment, RolesService } from '../../core/roles.service.js';
import { SynchronizationService } from '../../core/synchronization.service.js';
import { Viewport } from '../../core/viewport.js';
import { ProjectDashboard } from './project-dashboard.js';

const PROJECT: Project = {
  id: 'p1',
  name: 'Website Relaunch',
  description: null,
  repoUrl: null,
  docsPath: './docs',
  syncIntervalMinutes: 5,
  instantCloseMinutes: 5,
  staleAfterHours: 72,
  wipLimitDevelopment: null,
  wipLimitQa: null,
  wipLimitAgent: null,
  qaApprovalRequired: false,
  ledgerQaHandoff: false,
  progressRollupStrategy: 'EQUAL_WEIGHT_AVERAGE',
  status: 'ACTIVE',
  createdAt: '2026-09-01T09:00:00.000Z',
  lead: null,
};

function actor(overrides: Partial<Actor> = {}): Actor {
  return {
    id: 'a1',
    kind: 'HUMAN',
    displayName: 'Ana García',
    email: 'ana@pmhybrid.local',
    avatarUrl: null,
    isActive: true,
    createdAt: '2026-09-01T09:00:00.000Z',
    ...overrides,
  };
}

function member(actorRow: Actor, overrides: Partial<ProjectMember> = {}): ProjectMember {
  return {
    id: `m-${actorRow.id}`,
    projectId: 'p1',
    actorId: actorRow.id,
    joinedAt: '2026-09-01T09:00:00.000Z',
    isActive: true,
    actor: {
      id: actorRow.id,
      displayName: actorRow.displayName,
      kind: actorRow.kind,
      email: actorRow.email,
    },
    ...overrides,
  };
}

function role(overrides: Partial<Role> = {}): Role {
  return {
    id: 'r-dev',
    name: 'DEVELOPER',
    scope: 'PROJECT',
    isSystem: true,
    rolePermissions: [],
    ...overrides,
  };
}

function assignment(overrides: Partial<RoleAssignment> = {}): RoleAssignment {
  return {
    id: 'ar1',
    actorId: 'a1',
    roleId: 'r-dev',
    projectId: 'p1',
    role: { id: 'r-dev', name: 'DEVELOPER', scope: 'PROJECT' },
    actor: { id: 'a1', displayName: 'Ana García', kind: 'HUMAN', email: 'ana@pmhybrid.local' },
    ...overrides,
  };
}

describe('ProjectDashboard — role assignment (brief §4)', () => {
  const ana = actor({ id: 'a1', displayName: 'Ana García' });
  const carla = actor({ id: 'a2', displayName: 'Carla Díaz', email: 'carla@pmhybrid.local' });
  const devRole = role({ id: 'r-dev', name: 'DEVELOPER' });
  const qaRole = role({ id: 'r-qa', name: 'QA' });
  const adminGlobalRole = role({ id: 'r-admin', name: 'ADMIN', scope: 'GLOBAL' });

  let rolesService: {
    listRoles: ReturnType<typeof vi.fn>;
    listAssignments: ReturnType<typeof vi.fn>;
    assign: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };
  let projectsService: {
    listMembers: ReturnType<typeof vi.fn>;
    myPermissions: ReturnType<typeof vi.fn>;
    addMember: ReturnType<typeof vi.fn>;
    removeMember: ReturnType<typeof vi.fn>;
  };
  let permissions: string[];
  let signedInId: string;
  let routeData: { project: Project };
  let triggerSync: ReturnType<typeof vi.fn>;
  let listSyncRuns: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    triggerSync = vi.fn();
    listSyncRuns = vi.fn().mockResolvedValue([]);
    permissions = ['project.roles.manage', 'project.members.manage'];
    routeData = { project: PROJECT };
    signedInId = 'a9';
    rolesService = {
      listRoles: vi.fn().mockResolvedValue([devRole, qaRole, adminGlobalRole]),
      listAssignments: vi.fn().mockResolvedValue([assignment({ id: 'ar1', roleId: 'r-dev' })]),
      assign: vi.fn().mockResolvedValue(assignment({ id: 'ar2', roleId: 'r-qa' })),
      revoke: vi.fn().mockResolvedValue(undefined),
    };
    projectsService = {
      listMembers: vi.fn().mockResolvedValue([member(ana)]),
      // Reads `permissions` lazily so a test can reassign it after beforeEach runs.
      myPermissions: vi.fn().mockImplementation(() => Promise.resolve(permissions)),
      addMember: vi.fn().mockResolvedValue(member(carla)),
      removeMember: vi.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          // The route has read the project before the page opens (Roadmap GAP-57).
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ projectId: 'p1' }),
              data: routeData,
            },
          },
        },
        { provide: ProjectsService, useValue: projectsService },
        { provide: AuthService, useValue: { currentActor: () => ({ id: signedInId }) } },
        {
          provide: ActorsService,
          useValue: {
            listUsers: vi.fn().mockResolvedValue([ana, carla]),
            listAgents: vi.fn().mockResolvedValue([]),
          },
        },
        { provide: RolesService, useValue: rolesService },
        { provide: SynchronizationService, useValue: { triggerSync, listSyncRuns } },
      ],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(ProjectDashboard);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance };
  }

  it("lists each member's assigned project roles, PROJECT-scope only (not the GLOBAL ADMIN role)", async () => {
    const { fixture, component } = await render();
    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('DEVELOPER');
    expect(component.projectRoles().map((r) => r.name)).toEqual(['DEVELOPER', 'QA']);
    expect(component.availableRolesForMember('a1')).toEqual([qaRole]);
  });

  it("shows the project's lead, or 'sin asignar' when none is set (Roadmap GAP-32)", async () => {
    const { fixture } = await render();
    const normalized = (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    expect(normalized).toContain('Responsable: sin asignar');

    routeData.project = {
      ...PROJECT,
      lead: { id: 'a2', displayName: 'Carla Díaz', kind: 'HUMAN' },
    };
    const { fixture: withLead } = await render();
    const text = withLead.nativeElement.textContent as string;
    expect(text).toContain('Responsable:');
    expect(text).toContain('Carla Díaz');
  });

  it("names each member's role picker for that member, not by its placeholder (Roadmap BUG-21)", async () => {
    const { fixture } = await render();
    const picker = (fixture.nativeElement as HTMLElement).querySelector(
      '.members__add-role mat-select',
    );

    expect(picker?.getAttribute('aria-label')).toBe('Rol para asignar a Ana García');
  });

  it('hides the Assign control without project.roles.manage', async () => {
    permissions = [];
    const { fixture, component } = await render();

    expect(component.canManageRoles()).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('Asignar');
  });

  it('assigns a role, reloads assignments and clears the pending selection', async () => {
    const { component } = await render();

    component.setSelectedRoleFor('a1', 'r-qa');
    await component.assignRole('a1');

    expect(rolesService.assign).toHaveBeenCalledWith('p1', 'a1', 'r-qa');
    expect(rolesService.listAssignments).toHaveBeenCalledTimes(2); // initial load + reload
    expect(component.selectedRoleFor('a1')).toBeNull();
  });

  it('does nothing when assigning with no role selected', async () => {
    const { component } = await render();

    await component.assignRole('a1');
    expect(rolesService.assign).not.toHaveBeenCalled();
  });

  it('revokes a role assignment and reloads', async () => {
    const { component } = await render();

    await component.revokeRole(assignment({ id: 'ar1' }));
    expect(rolesService.revoke).toHaveBeenCalledWith('p1', 'ar1');
    expect(rolesService.listAssignments).toHaveBeenCalledTimes(2);
  });

  it('surfaces the API error message when a role assignment fails', async () => {
    rolesService.assign.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 400, error: { message: 'No such role' } }),
    );
    const { component } = await render();

    component.setSelectedRoleFor('a1', 'r-qa');
    await component.assignRole('a1');

    expect(component.roleErrorMessage()).toBe('Ese rol no existe.');
  });

  it('adds a member and assigns the chosen role in one action', async () => {
    const { component } = await render();
    expect(component.candidateActors().map((a) => a.id)).toEqual(['a2']);

    component.selectedActorId.set('a2');
    component.selectedNewMemberRoleId.set('r-qa');
    await component.addMember();

    expect(projectsService.addMember).toHaveBeenCalledWith('p1', 'a2');
    expect(rolesService.assign).toHaveBeenCalledWith('p1', 'a2', 'r-qa');
    expect(component.selectedActorId()).toBeNull();
    expect(component.selectedNewMemberRoleId()).toBeNull();
  });

  it('adds a member with no role when none was picked', async () => {
    const { component } = await render();

    component.selectedActorId.set('a2');
    await component.addMember();

    expect(projectsService.addMember).toHaveBeenCalledWith('p1', 'a2');
    expect(rolesService.assign).not.toHaveBeenCalled();
  });

  it('keeps the member added even if assigning its role fails, and surfaces the error', async () => {
    rolesService.assign.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 400, error: { message: 'No such role' } }),
    );
    const { component } = await render();

    component.selectedActorId.set('a2');
    component.selectedNewMemberRoleId.set('r-qa');
    await component.addMember();

    expect(projectsService.addMember).toHaveBeenCalledWith('p1', 'a2');
    expect(component.roleErrorMessage()).toBe('Ese rol no existe.');
  });

  it('names the Roadmap entries a sync could not read, instead of hiding them (Roadmap BUG-05)', async () => {
    triggerSync.mockResolvedValue({
      id: 's1',
      projectId: 'p1',
      startedAt: '2026-09-21T10:00:00.000Z',
      finishedAt: '2026-09-21T10:00:01.000Z',
      trigger: 'MANUAL',
      status: 'PARTIAL',
      summary: {
        tasksCreated: 0,
        tasksUpdated: 1,
        conflictsRaised: 0,
        entryErrors: [{ id: 'F1-T104', line: 42, reason: 'Nested mappings are not allowed' }],
      },
    });
    const { fixture, component } = await render();

    await component.syncNow();
    fixture.detectChanges();

    const text = (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    expect(text).toContain('no pudo leer 1 entrada del Roadmap');
    expect(text).toContain('F1-T104 (línea 42): Nested mappings are not allowed');
  });

  it('shows why a manual sync failed rather than failing silently (Roadmap BUG-05)', async () => {
    triggerSync.mockRejectedValue(
      new HttpErrorResponse({
        status: 422,
        error: { message: 'Roadmap.md: unterminated yaml block for entry "T-1"' },
      }),
    );
    const { fixture, component } = await render();

    await component.syncNow();
    fixture.detectChanges();

    expect(component.syncing()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain(
      'No se pudo sincronizar: Roadmap.md: unterminated yaml block for entry "T-1"',
    );
  });

  it('shows the last sync from the moment the header opens, in words (Roadmap UX-01)', async () => {
    listSyncRuns.mockResolvedValue([
      {
        id: 's2',
        projectId: 'p1',
        startedAt: '2026-09-21T10:00:00.000Z',
        finishedAt: '2026-09-21T10:00:02.000Z',
        trigger: 'SCHEDULED',
        status: 'PARTIAL',
        summary: { tasksCreated: 1, tasksUpdated: 2, conflictsRaised: 3 },
      },
    ]);
    const { fixture } = await render();

    const text = (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    expect(text).toContain('Última sincronización con avisos');
    expect(text).toContain('(1 creadas, 2 actualizadas, 3 conflictos)');
    expect(text).not.toContain('PARTIAL');
  });

  it('says how many tasks the last sync removed and brought back (Roadmap GAP-77)', async () => {
    listSyncRuns.mockResolvedValue([
      {
        id: 's3',
        projectId: 'p1',
        startedAt: '2026-12-04T10:00:00.000Z',
        finishedAt: '2026-12-04T10:00:02.000Z',
        trigger: 'SCHEDULED',
        status: 'SUCCESS',
        summary: { tasksRemoved: 2, tasksRestored: 1 },
      },
    ]);
    const { fixture } = await render();

    const text = (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    expect(text).toContain('(0 creadas, 0 actualizadas, 0 conflictos, 2 eliminadas, 1 restaurada)');
  });

  it('lists the dependencies left unlinked because they would close a loop (Roadmap BUG-06c)', async () => {
    listSyncRuns.mockResolvedValue([
      {
        id: 's4',
        projectId: 'p1',
        startedAt: '2026-09-21T10:00:00.000Z',
        finishedAt: '2026-09-21T10:00:01.000Z',
        trigger: 'SCHEDULED',
        status: 'PARTIAL',
        summary: { skippedCycles: [{ from: 'PMH-H', to: 'PMH-G' }] },
      },
    ]);
    const { fixture } = await render();

    const text = (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    expect(text).toContain('dependencias en círculo');
    expect(text).toContain('PMH-H depende de PMH-G');
  });

  it('says so when the project has never synced', async () => {
    const { fixture } = await render();

    expect(fixture.nativeElement.textContent).toContain('Sin sincronizar todavía');
  });

  describe('"Sincronizar ahora" (Roadmap BUG-26)', () => {
    const syncButton = (host: HTMLElement) => host.querySelector('.page-header__actions button');

    it('is offered with task.write', async () => {
      permissions = ['task.write'];
      const { fixture } = await render();

      expect(syncButton(fixture.nativeElement)?.textContent?.trim()).toBe('Sincronizar ahora');
    });

    it('is not offered without task.write', async () => {
      permissions = [];
      const { fixture } = await render();

      expect(syncButton(fixture.nativeElement)).toBeNull();
    });
  });

  it('shows why the last sync failed without anyone pressing anything', async () => {
    listSyncRuns.mockResolvedValue([
      {
        id: 's3',
        projectId: 'p1',
        startedAt: '2026-09-21T10:00:00.000Z',
        finishedAt: '2026-09-21T10:00:01.000Z',
        trigger: 'SCHEDULED',
        status: 'FAILED',
        summary: { error: 'Roadmap.md: unterminated yaml block for entry "T-1"' },
      },
    ]);
    const { fixture, component } = await render();

    expect(component.lastSyncNeedsAttention()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'La última sincronización falló: Roadmap.md: unterminated yaml block for entry "T-1"',
    );
  });

  it('says so when the page cannot be loaded, instead of rendering an empty header', async () => {
    projectsService.myPermissions.mockRejectedValue(
      new HttpErrorResponse({ status: 500, error: { message: 'Something broke' } }),
    );
    const { fixture, component } = await render();

    expect(component.loadError()).toBe('Something broke');
    expect(fixture.nativeElement.textContent).toContain('Something broke');
  });

  describe('removing a member (Roadmap GAP-67)', () => {
    const NAME = 'Carla Díaz';

    beforeEach(() => {
      // Carla is a member until the list is read again.
      projectsService.listMembers.mockResolvedValueOnce([member(ana), member(carla)]);
    });

    const offered = (root: HTMLElement) =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('button[aria-label^="Quitar a "]'));
    const offer = (root: HTMLElement) =>
      root.querySelector<HTMLButtonElement>(`button[aria-label="Quitar a ${NAME} del proyecto"]`);
    const confirmation = (root: HTMLElement) =>
      root.querySelector<HTMLElement>(`[role="group"][aria-label="Confirmar quitar a ${NAME}"]`);
    const answer = (root: HTMLElement, label: string) =>
      Array.from(confirmation(root)!.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === label,
      )!;
    const words = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();

    async function open() {
      const { fixture, component } = await render();
      const root = fixture.nativeElement as HTMLElement;
      const settle = async () => {
        await new Promise((resolve) => setTimeout(resolve));
        fixture.detectChanges();
        await fixture.whenStable();
      };
      return { fixture, component, root, settle };
    }

    async function ask() {
      const page = await open();
      offer(page.root)!.click();
      await page.settle();
      return page;
    }

    async function confirm() {
      const page = await ask();
      answer(page.root, 'Quitar del proyecto').click();
      await page.settle();
      return page;
    }

    it('offers nothing without project.members.manage', async () => {
      permissions = ['project.roles.manage'];
      const { root } = await open();

      expect(offered(root)).toHaveLength(0);
    });

    it('offers it for every member but the person signed in (ADR-036)', async () => {
      signedInId = 'a1';
      const { root } = await open();

      expect(offered(root).map((button) => button.getAttribute('aria-label'))).toEqual([
        'Quitar a Carla Díaz del proyecto',
      ]);
    });

    it('asks first, saying what happens to their roles and their open tasks', async () => {
      const { root } = await ask();

      expect(words(confirmation(root)!)).toContain(
        'Pierde el acceso a este proyecto y los roles que tenía en él. Sus tareas abiertas quedan ' +
          'sin responsable, también en el Roadmap: las ASIGNADA vuelven a PENDIENTE y las que ya ' +
          'están en curso conservan su estado. Las terminadas no cambian.',
      );
    });

    it('leaves the keyboard on "Cancelar" while it asks', async () => {
      const { root } = await ask();

      expect(document.activeElement).toBe(answer(root, 'Cancelar'));
    });

    it('warns that the project is left without a lead when the member leads it', async () => {
      routeData.project = { ...PROJECT, lead: { id: 'a2', displayName: NAME, kind: 'HUMAN' } };
      const { root } = await ask();

      expect(words(confirmation(root)!)).toContain('El proyecto queda sin responsable.');
    });

    it('says nothing about the lead for a member who is not it', async () => {
      const { root } = await ask();

      expect(words(confirmation(root)!)).not.toContain('El proyecto queda sin responsable.');
    });

    it('removes nobody on cancel', async () => {
      const { root, settle } = await ask();

      answer(root, 'Cancelar').click();
      await settle();

      expect(projectsService.removeMember).not.toHaveBeenCalled();
    });

    it('gives the keyboard back to the button that asked on cancel', async () => {
      const { root, settle } = await ask();

      answer(root, 'Cancelar').click();
      await settle();

      expect(document.activeElement).toBe(offer(root));
    });

    it('removes that member from this project on confirm', async () => {
      await confirm();

      expect(projectsService.removeMember).toHaveBeenCalledWith('p1', 'a2');
    });

    it('takes the member off the list and offers them to be added again', async () => {
      const { component, root } = await confirm();

      expect(offer(root)).toBeNull();
      expect(component.candidateActors().map((candidate) => candidate.id)).toEqual(['a2']);
    });

    it('reads the project roles again, since the removal revoked theirs', async () => {
      await confirm();

      expect(rolesService.listAssignments).toHaveBeenCalledTimes(2);
    });

    it('has the section in view read its tasks again', async () => {
      const { fixture } = await confirm();

      expect(fixture.debugElement.injector.get(ProjectContext).synced()).toBe(1);
    });

    it('shows the project without a lead once its lead is removed', async () => {
      routeData.project = { ...PROJECT, lead: { id: 'a2', displayName: NAME, kind: 'HUMAN' } };
      const { root } = await confirm();

      expect(words(root)).toContain('Responsable: sin asignar');
    });

    it('says that it happened', async () => {
      const { root } = await confirm();

      expect(words(root.querySelector('.members-notice')!)).toBe(
        'Carla Díaz ya no es miembro del proyecto.',
      );
    });

    it('moves the keyboard to the members heading, the button being gone', async () => {
      const { root } = await confirm();

      expect(document.activeElement).toBe(root.querySelector('#members-heading'));
    });

    it('keeps the member, and says why, when the API refuses', async () => {
      projectsService.removeMember.mockRejectedValueOnce(
        new HttpErrorResponse({ status: 403, error: { message: 'Not allowed here' } }),
      );
      const { root } = await confirm();

      expect(words(root.querySelector('[role="alert"]')!)).toContain('Not allowed here');
      expect(confirmation(root)).not.toBeNull();
    });
  });

  describe('members on a phone (Roadmap UX-02b)', () => {
    async function renderCompact(compact: boolean) {
      TestBed.inject(Viewport).compact.set(compact);
      return render();
    }

    it('folds the members behind a button that says how many there are, and unfolds them on request', async () => {
      const { fixture, component } = await renderCompact(true);
      const root = fixture.nativeElement as HTMLElement;

      expect(root.querySelector('.members__list')).toBeNull();
      const toggle = root.querySelector<HTMLButtonElement>('.members__toggle')!;
      expect(toggle.textContent).toContain('Miembros (1)');
      expect(toggle.getAttribute('aria-expanded')).toBe('false');

      toggle.click();
      fixture.detectChanges();

      expect(component.membersOpen()).toBe(true);
      expect(root.querySelector('.members__list')).not.toBeNull();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
    });

    it('shows the members, and no button to fold them, on a wide screen', async () => {
      const { fixture } = await renderCompact(false);
      const root = fixture.nativeElement as HTMLElement;

      expect(root.querySelector('.members__toggle')).toBeNull();
      expect(root.querySelector('.members__list')).not.toBeNull();
    });
  });
});
