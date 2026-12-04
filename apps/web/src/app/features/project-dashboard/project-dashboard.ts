import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { actorKindLabel } from '../../core/actor-kind.js';
import { Actor, ActorsService } from '../../core/actors.service.js';
import { translateApiMessage } from '../../core/api-messages.js';
import { AuthService } from '../../core/auth.service.js';
import { describeHttpError } from '../../core/http-error.js';
import { ProjectContext } from '../../core/project-context.js';
import { ProjectMembers } from '../../core/project-members.js';
import { Project, ProjectMember, ProjectsService } from '../../core/projects.service.js';
import { Role, RoleAssignment, RolesService } from '../../core/roles.service.js';
import { removalCounts, syncNeedsAttention, syncStatusLabel } from '../../core/sync-status.js';
import { SyncRun, SynchronizationService } from '../../core/synchronization.service.js';
import { Viewport } from '../../core/viewport.js';
import { ScrollCue, showWhenActive } from '../../shared/scroll-cue';

const TASK_WRITE = 'task.write';

/** Project header inside the app shell: identity, sync, members and the section tabs. */
@Component({
  selector: 'app-project-dashboard',
  imports: [
    DatePipe,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    FormsModule,
    MatButtonModule,
    MatSelectModule,
    ScrollCue,
  ],
  providers: [ProjectContext, ProjectMembers],
  templateUrl: './project-dashboard.html',
  styleUrl: './project-dashboard.scss',
})
export class ProjectDashboard implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly projectsService = inject(ProjectsService);
  private readonly actorsService = inject(ActorsService);
  private readonly rolesService = inject(RolesService);
  private readonly synchronizationService = inject(SynchronizationService);
  private readonly context = inject(ProjectContext);
  private readonly projectMembers = inject(ProjectMembers);
  private readonly authService = inject(AuthService);
  private readonly injector = inject(Injector);

  readonly tabs = [
    { label: 'Kanban', path: 'kanban' },
    { label: 'Progreso', path: 'progress' },
    { label: 'Seguimiento', path: 'pace' },
    { label: 'Riesgos', path: 'risks' },
    { label: 'Informe', path: 'report' },
    { label: 'Documentos', path: 'documents' },
    { label: 'Conflictos', path: 'conflicts' },
    { label: 'Auditoría', path: 'audit' },
    { label: 'Configuración', path: 'settings' },
  ] as const;
  readonly kindLabel = actorKindLabel;
  readonly showWhenActive = showWhenActive;
  readonly viewport = inject(Viewport);
  /** On a phone the members are folded away until asked for; on a wide screen they are always shown. */
  readonly membersOpen = signal(false);

  readonly project = this.context.project;
  readonly members = this.projectMembers.list;
  /** Everyone there is, as read when the header opened: who may join comes out of it. */
  private readonly everyone = signal<Actor[]>([]);
  /** Not a member yet, and active: the API rejects the rest, so they are never offered. */
  readonly candidateActors = computed(() => {
    const memberActorIds = new Set(this.members().map((m) => m.actorId));
    return this.everyone().filter((a) => a.isActive && !memberActorIds.has(a.id));
  });
  readonly canManageMembers = signal(false);
  readonly selectedActorId = signal<string | null>(null);
  /** Role picked in the same "add a member" form — optional, assigned right after the member is added. */
  readonly selectedNewMemberRoleId = signal<string | null>(null);
  readonly syncing = signal(false);
  /** A run creates and changes tasks, so the button is for whoever may write them (Roadmap BUG-26). */
  readonly canSync = computed(() => this.context.permissions().includes(TASK_WRITE));
  readonly lastSyncRun = signal<SyncRun | null>(null);
  readonly syncStatusLabel = syncStatusLabel;
  readonly removalCounts = removalCounts;
  /** The last run failed: why, from the run itself, so it is visible without pressing anything (Roadmap UX-01). */
  readonly lastSyncFailure = computed(() => {
    const run = this.lastSyncRun();
    if (run?.status !== 'FAILED') {
      return null;
    }
    return run.summary?.error ? translateApiMessage(run.summary.error) : 'Error desconocido';
  });
  readonly lastSyncNeedsAttention = computed(() => {
    const run = this.lastSyncRun();
    return run ? syncNeedsAttention(run.status) : false;
  });
  /** Dependencies the last run left unlinked because they would close a loop in the document. */
  readonly skippedCycles = computed(() => this.lastSyncRun()?.summary?.skippedCycles ?? []);
  /** The project could not be loaded at all. */
  readonly loadError = signal<string | null>(null);
  /** Why "Sincronizar ahora" failed (a 422 carries the readable reason), or null. */
  readonly syncErrorMessage = signal<string | null>(null);
  /** Roadmap entries the last run could not read; their tasks were left as they were. */
  readonly entryErrors = computed(() => this.lastSyncRun()?.summary?.entryErrors ?? []);

  /** Project-scoped roles (brief §4) — assignment reuses the roles.controller.ts catalog, filtered client-side. */
  readonly projectRoles = signal<Role[]>([]);
  readonly roleAssignments = signal<RoleAssignment[]>([]);
  readonly canManageRoles = signal(false);
  readonly roleErrorMessage = signal<string | null>(null);
  /** One pending role-to-assign selection per member row, keyed by actorId. */
  private readonly selectedRoleByActor = signal<Record<string, string | null>>({});

  /** The member whose removal is being asked about, by actorId (Roadmap GAP-67). */
  readonly confirmingRemoval = signal<string | null>(null);
  readonly removing = signal(false);
  readonly removalError = signal<string | null>(null);
  /** What the last removal did, said where a screen reader hears it. */
  readonly removalNotice = signal('');
  private readonly membersHeading = viewChild<ElementRef<HTMLElement>>('membersHeading');
  private readonly keepButton = viewChild('keepButton', { read: ElementRef<HTMLButtonElement> });
  private readonly removeButtons = viewChildren('removeButton', {
    read: ElementRef<HTMLButtonElement>,
  });

  private get projectId(): string {
    return this.route.snapshot.paramMap.get('projectId')!;
  }

  async ngOnInit(): Promise<void> {
    try {
      await this.load();
    } catch (error) {
      this.loadError.set(describeHttpError(error, 'No se pudo cargar el proyecto.'));
    }
  }

  private async load(): Promise<void> {
    const projectId = this.projectId;
    void this.loadLastSyncRun(projectId);
    // The route read the project before this page opened.
    const project = this.route.snapshot.data['project'] as Project;
    const [, permissions, users, agents, roles, assignments] = await Promise.all([
      this.projectMembers.load(projectId),
      this.projectsService.myPermissions(projectId),
      this.actorsService.listUsers(),
      this.actorsService.listAgents(),
      this.rolesService.listRoles(),
      this.rolesService.listAssignments(projectId),
    ]);

    this.context.project.set(project);
    this.context.permissions.set(permissions);
    this.context.actorNames.set(new Map([...users, ...agents].map((a) => [a.id, a.displayName])));
    this.canManageMembers.set(permissions.includes('project.members.manage'));
    this.canManageRoles.set(permissions.includes('project.roles.manage'));
    this.projectRoles.set(roles.filter((r) => r.scope === 'PROJECT'));
    this.roleAssignments.set(assignments);
    this.everyone.set([...users, ...agents]);
  }

  /** The header shows the last run from the moment it opens, not only after "Sincronizar ahora" was pressed. */
  private async loadLastSyncRun(projectId: string): Promise<void> {
    try {
      const runs = await this.synchronizationService.listSyncRuns(projectId);
      if (!this.lastSyncRun()) {
        this.lastSyncRun.set(runs[0] ?? null);
      }
    } catch {
      // Best effort: the header simply shows no run.
    }
  }

  rolesForMember(actorId: string): RoleAssignment[] {
    return this.roleAssignments().filter((a) => a.actorId === actorId);
  }

  /** Roles not already assigned to this member — nothing left to offer once they hold every project role. */
  availableRolesForMember(actorId: string): Role[] {
    const assignedRoleIds = new Set(this.rolesForMember(actorId).map((a) => a.roleId));
    return this.projectRoles().filter((r) => !assignedRoleIds.has(r.id));
  }

  selectedRoleFor(actorId: string): string | null {
    return this.selectedRoleByActor()[actorId] ?? null;
  }

  setSelectedRoleFor(actorId: string, roleId: string | null): void {
    this.selectedRoleByActor.set({ ...this.selectedRoleByActor(), [actorId]: roleId });
  }

  async assignRole(actorId: string): Promise<void> {
    const roleId = this.selectedRoleFor(actorId);
    if (!roleId) {
      return;
    }
    this.roleErrorMessage.set(null);
    try {
      await this.rolesService.assign(this.projectId, actorId, roleId);
      this.setSelectedRoleFor(actorId, null);
      this.roleAssignments.set(await this.rolesService.listAssignments(this.projectId));
    } catch (error) {
      this.roleErrorMessage.set(describeHttpError(error));
    }
  }

  async revokeRole(assignment: RoleAssignment): Promise<void> {
    this.roleErrorMessage.set(null);
    try {
      await this.rolesService.revoke(this.projectId, assignment.id);
      this.roleAssignments.set(await this.rolesService.listAssignments(this.projectId));
    } catch (error) {
      this.roleErrorMessage.set(describeHttpError(error));
    }
  }

  /** "Sincronizar ahora" (brief §11). */
  async syncNow(): Promise<void> {
    this.syncing.set(true);
    this.syncErrorMessage.set(null);
    try {
      this.lastSyncRun.set(await this.synchronizationService.triggerSync(this.projectId));
      // The section in view (the board) reads its tasks again: the run may have changed them (Roadmap BUG-27).
      this.context.synced.update((count) => count + 1);
    } catch (error) {
      this.syncErrorMessage.set(describeHttpError(error, 'No se pudo sincronizar.'));
    } finally {
      this.syncing.set(false);
    }
  }

  /** Adds the selected actor as a member and, when a role was also picked, assigns it in the same action. */
  async addMember(): Promise<void> {
    const actorId = this.selectedActorId();
    if (!actorId) {
      return;
    }
    this.roleErrorMessage.set(null);
    await this.projectsService.addMember(this.projectId, actorId);

    const roleId = this.selectedNewMemberRoleId();
    if (roleId) {
      try {
        await this.rolesService.assign(this.projectId, actorId, roleId);
      } catch (error) {
        this.roleErrorMessage.set(describeHttpError(error));
      }
      this.roleAssignments.set(await this.rolesService.listAssignments(this.projectId));
    }

    this.selectedActorId.set(null);
    this.selectedNewMemberRoleId.set(null);
    await this.projectMembers.reload(this.projectId);
  }

  /** Nobody takes themselves out from here: they would lose the project the page is of (ADR-036). */
  canRemove(member: ProjectMember): boolean {
    return this.canManageMembers() && member.actorId !== this.authService.currentActor()?.id;
  }

  askRemoval(member: ProjectMember): void {
    this.removalError.set(null);
    this.removalNotice.set('');
    this.confirmingRemoval.set(member.actorId);
    this.focusAfterRender(() => this.keepButton());
  }

  cancelRemoval(member: ProjectMember): void {
    this.removalError.set(null);
    this.confirmingRemoval.set(null);
    this.focusAfterRender(() =>
      this.removeButtons().find(
        (button) => button.nativeElement.dataset['actor'] === member.actorId,
      ),
    );
  }

  /** Takes a member out of the project: their roles go with them and their open tasks are left unassigned (BUG-08). */
  async removeMember(member: ProjectMember): Promise<void> {
    const name = member.actor.displayName;
    this.removing.set(true);
    this.removalError.set(null);
    try {
      await this.projectsService.removeMember(this.projectId, member.actorId);
    } catch (error) {
      this.removalError.set(describeHttpError(error, `No se pudo quitar a ${name}.`));
      this.removing.set(false);
      return;
    }
    // The API takes the lead away with the membership.
    this.context.project.update((project) =>
      project?.lead?.id === member.actorId ? { ...project, lead: null } : project,
    );
    // The section in view (the board) reads its tasks again: theirs were just left unassigned.
    this.context.synced.update((count) => count + 1);
    try {
      await this.projectMembers.reload(this.projectId);
      this.roleAssignments.set(await this.rolesService.listAssignments(this.projectId));
    } catch (error) {
      this.removalError.set(
        describeHttpError(
          error,
          'Se quitó, pero la lista no se pudo actualizar: recarga la página.',
        ),
      );
    }
    this.confirmingRemoval.set(null);
    this.removing.set(false);
    this.removalNotice.set(`${name} ya no es miembro del proyecto.`);
    // The button that asked is gone with the row.
    this.focusAfterRender(() => this.membersHeading());
  }

  private focusAfterRender(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }
}
