import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { BoardFilters, type BoardLane } from '../../core/board.js';
import { ListState, filtersToTableQuery } from '../../core/board-query.js';
import type { ProjectHierarchy } from '../../core/hierarchy.service.js';
import { describeHttpError } from '../../core/http-error.js';
import { ProjectContext } from '../../core/project-context.js';
import {
  asTheBoardReads,
  everyTableTask,
  tasksCsv,
  tasksFileName,
} from '../../core/task-export.js';
import { TaskCard, TasksService } from '../../core/tasks.service.js';

/**
 * Downloads the tasks of a view as CSV (Roadmap TASK-53): what the filters keep, and nothing else. The
 * board hands over the lanes it draws, written as they are read (Roadmap BUG-34); the list holds only a
 * page, so every page is read again, with its filters and in its order. Reading is all it does, so it
 * asks for no permission beyond seeing the project.
 */
@Component({
  selector: 'app-export-tasks',
  imports: [MatButtonModule],
  template: `
    <button
      mat-stroked-button
      type="button"
      [disabled]="busy() || count() === 0"
      (click)="export()"
    >
      @if (busy()) {
        Exportando…
      } @else {
        Exportar<span class="export__format"> CSV</span>
      }
    </button>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
    }

    /* On a phone the row of the board's title has no room for the format: the word alone is shown, and
       the button's name keeps both (Roadmap GAP-56). */
    @media (max-width: 720px) {
      .export__format {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
  `,
})
export class ExportTasks {
  private readonly tasksService = inject(TasksService);
  private readonly context = inject(ProjectContext, { optional: true });
  private readonly document = inject(DOCUMENT);

  readonly projectId = input.required<string>();
  readonly source = input.required<'board' | 'list'>();
  readonly filters = input.required<BoardFilters>();
  readonly list = input.required<ListState>();
  readonly hierarchy = input.required<ProjectHierarchy>();
  /** The board's lanes, with every card its filters keep, whatever a column has folded away. */
  readonly lanes = input<readonly BoardLane[]>([]);
  /** How many tasks the list's filters keep, on all its pages. */
  readonly listTotal = input(0);

  readonly count = computed(() =>
    this.source() === 'list'
      ? this.listTotal()
      : this.lanes().reduce((total, lane) => total + lane.count, 0),
  );
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  async export(): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const cards =
        this.source() === 'list' ? await this.everyListed() : asTheBoardReads(this.lanes());
      this.download(tasksCsv(cards, this.hierarchy()));
    } catch (error) {
      this.error.set(describeHttpError(error, 'No se pudieron exportar las tareas.'));
    } finally {
      this.busy.set(false);
    }
  }

  private everyListed(): Promise<TaskCard[]> {
    // What is asked is fixed at the click: a filter changed while the pages are read does not mix two lists.
    const projectId = this.projectId();
    const { sort, dir } = this.list();
    const query = { ...filtersToTableQuery(this.filters()), sort, dir };
    return everyTableTask((offset, limit) =>
      this.tasksService.table(projectId, { ...query, offset, limit }),
    );
  }

  private download(csv: string): void {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = tasksFileName(this.context?.project()?.name ?? 'proyecto', new Date());
    link.click();
    URL.revokeObjectURL(url);
  }
}
