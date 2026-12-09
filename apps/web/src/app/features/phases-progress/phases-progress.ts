import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HierarchyService } from '../../core/hierarchy.service.js';
import { statusCountEntries } from '../../core/status-counts.js';
import { statusLabel } from '../../core/task-status-policy.js';
import { ProjectProgressTree, TasksService } from '../../core/tasks.service.js';
import { ProgressBar } from '../../shared/progress-bar/progress-bar.js';
import { ProgressTaskNodeItem } from './progress-task-node.js';

/** A phase or an epic the sync removed because its entry left the Roadmap (Roadmap GAP-78). */
interface RemovedStructure {
  id: string;
  kind: string;
  name: string;
  removedAt: string | null;
}

/** Phase/epic/task progress with per-node status-by-count breakdowns and a nested subtask tree (brief §16). */
@Component({
  selector: 'app-phases-progress',
  imports: [DatePipe, ProgressBar, ProgressTaskNodeItem],
  templateUrl: './phases-progress.html',
  styleUrl: './phases-progress.scss',
})
export class PhasesProgress implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly tasksService = inject(TasksService);
  private readonly hierarchyService = inject(HierarchyService);

  readonly tree = signal<ProjectProgressTree | null>(null);
  readonly loading = signal(true);
  /** The phases and epics that left the Roadmap unfinished: out of the tree, listed here (Roadmap GAP-78). */
  readonly removed = signal<RemovedStructure[]>([]);
  readonly countsFor = statusCountEntries;
  readonly statusLabel = statusLabel;

  async ngOnInit(): Promise<void> {
    const projectId = this.route.parent!.snapshot.paramMap.get('projectId')!;
    this.loading.set(true);
    try {
      this.tree.set(await this.tasksService.getProjectProgress(projectId));
    } finally {
      this.loading.set(false);
    }
    try {
      const { phases, epics } = await this.hierarchyService.loadRemoved(projectId);
      this.removed.set([
        ...phases.map((item) => ({
          id: item.id,
          kind: 'Fase',
          name: item.name,
          removedAt: item.deletedAt ?? null,
        })),
        ...epics.map((item) => ({
          id: item.id,
          kind: 'Épica',
          name: item.name,
          removedAt: item.deletedAt ?? null,
        })),
      ]);
    } catch {
      // Best effort: the list only says what the tree leaves out.
    }
  }
}
