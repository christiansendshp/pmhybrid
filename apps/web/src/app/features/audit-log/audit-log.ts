import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { LabelPipe } from '../../shared/label.pipe.js';
import { ScrollCue } from '../../shared/scroll-cue';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { actorKindLabel } from '../../core/actor-kind.js';
import { describeAuditChanges, unnamedReferences } from '../../core/audit-format.js';
import { AUDIT_ORIGINS, AuditEvent, AuditOrigin, AuditService } from '../../core/audit.service.js';
import { HierarchyService } from '../../core/hierarchy.service.js';
import { ProjectContext } from '../../core/project-context.js';
import { TasksService } from '../../core/tasks.service.js';

const PAGE_SIZE = 50;

/** The entity types the API audits today (apps/api/src/modules/audit). */
const AUDIT_ENTITY_TYPES = [
  'Project',
  'Task',
  'ProjectMember',
  'ActorRole',
  'Phase',
  'Epic',
  'Template',
  'SyncRun',
] as const;

/** A project's change history (brief §25, §31 "historial de cambios"), newest first. */
@Component({
  selector: 'app-audit-log',
  imports: [
    LabelPipe,
    DatePipe,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatSelectModule,
    ScrollCue,
  ],
  templateUrl: './audit-log.html',
  styleUrl: './audit-log.scss',
})
export class AuditLog implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auditService = inject(AuditService);
  private readonly hierarchyService = inject(HierarchyService);
  private readonly tasksService = inject(TasksService);
  private readonly context = inject(ProjectContext, { optional: true });

  readonly origins = AUDIT_ORIGINS;
  readonly entityTypes = AUDIT_ENTITY_TYPES;
  readonly events = signal<AuditEvent[]>([]);
  readonly loading = signal(false);
  readonly hasMore = signal(false);
  readonly originFilter = signal<AuditOrigin | null>(null);
  readonly entityTypeFilter = signal<string | null>(null);
  /** The phases, epics, templates and tasks the events name by id, read only once a page names one (Roadmap BUG-30). */
  private readonly otherNames = signal<ReadonlyMap<string, string>>(new Map());
  private hierarchyAsked = false;
  private tasksAsked = false;
  /** People and agents come with the project's header; the rest is read here when needed. */
  readonly names = computed(
    () => new Map([...(this.context?.actorNames() ?? new Map()), ...this.otherNames()]),
  );
  readonly describeChanges = (event: AuditEvent) => describeAuditChanges(event, this.names());
  readonly actorKindLabel = actorKindLabel;

  private get projectId(): string {
    return this.route.parent!.snapshot.paramMap.get('projectId')!;
  }

  async ngOnInit(): Promise<void> {
    await this.loadPage();
  }

  async onFilterChange(): Promise<void> {
    this.events.set([]);
    await this.loadPage();
  }

  async loadOlder(): Promise<void> {
    await this.loadPage(this.events().at(-1)?.id);
  }

  private async loadPage(cursor?: string): Promise<void> {
    this.loading.set(true);
    try {
      const page = await this.auditService.listForProject(this.projectId, {
        origin: this.originFilter() ?? undefined,
        entityType: this.entityTypeFilter() ?? undefined,
        cursor,
        limit: PAGE_SIZE,
      });
      this.events.set([...this.events(), ...page]);
      this.hasMore.set(page.length === PAGE_SIZE);
    } finally {
      this.loading.set(false);
    }
    void this.readNames(this.events());
  }

  /** Reads what the events name by id and the page does not know yet; a list that cannot be read leaves the short id. */
  private async readNames(events: AuditEvent[]): Promise<void> {
    const needed = unnamedReferences(events, this.names());
    const reads: Promise<[string, string][]>[] = [];
    if (needed.hierarchy && !this.hierarchyAsked) {
      this.hierarchyAsked = true;
      reads.push(
        this.hierarchyService.load(this.projectId).then(async ({ phases, epics, templates }) => {
          // The removed ones are still named by the events that took them down.
          const removed = await this.hierarchyService
            .loadRemoved(this.projectId)
            .catch(() => ({ phases: [], epics: [] }));
          return [...phases, ...epics, ...templates, ...removed.phases, ...removed.epics].map(
            (item): [string, string] => [item.id, item.name],
          );
        }),
      );
    }
    if (needed.tasks && !this.tasksAsked) {
      this.tasksAsked = true;
      reads.push(
        this.tasksService
          .listForProject(this.projectId)
          .then((tasks) => tasks.map((task): [string, string] => [task.id, task.title])),
      );
    }
    for (const read of reads) {
      try {
        const found = await read;
        this.otherNames.update((names) => new Map([...names, ...found]));
      } catch {
        // Best effort: the change list keeps the start of the id.
      }
    }
  }
}
