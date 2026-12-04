import { DatePipe } from '@angular/common';
import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { actorKindLabel } from '../../core/actor-kind.js';
import { describeHttpError } from '../../core/http-error.js';
import { COMMENT_MAX_LENGTH, TaskComment, TasksService } from '../../core/tasks.service.js';

/**
 * The thread of a task, on its page (Roadmap GAP-68): what was written, by whom and when, and a field to
 * add to it. Whoever is a member of the project may write, which is all the API asks (GAP-31). It reads
 * on its own, so a thread that cannot be read leaves the rest of the page as it is.
 */
@Component({
  selector: 'app-task-comments',
  imports: [DatePipe, FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  templateUrl: './task-comments.html',
  styleUrl: './task-comments.scss',
})
export class TaskComments {
  private readonly tasksService = inject(TasksService);

  readonly projectId = input.required<string>();
  readonly taskId = input.required<string>();

  /** Null until they are read, so an empty thread is not announced before it is known to be one. */
  readonly comments = signal<TaskComment[] | null>(null);
  readonly loadError = signal<string | null>(null);
  readonly draft = signal('');
  readonly sending = signal(false);
  readonly sendError = signal<string | null>(null);
  readonly maxLength = COMMENT_MAX_LENGTH;
  readonly kindLabel = actorKindLabel;

  constructor() {
    // The page is reused between a task and its subtasks or parent: another task is another thread.
    effect(() => {
      this.projectId();
      this.taskId();
      untracked(() => {
        this.comments.set(null);
        this.draft.set('');
        this.sendError.set(null);
        void this.read();
      });
    });
  }

  async send(): Promise<void> {
    const body = this.draft().trim();
    if (!body || this.sending()) {
      return;
    }
    const taskId = this.taskId();
    this.sending.set(true);
    this.sendError.set(null);
    try {
      await this.tasksService.addComment(this.projectId(), taskId, body);
      if (taskId === this.taskId()) {
        this.draft.set('');
        await this.read();
      }
    } catch (error) {
      if (taskId === this.taskId()) {
        this.sendError.set(describeHttpError(error, 'No se pudo guardar el comentario.'));
      }
    } finally {
      this.sending.set(false);
    }
  }

  private async read(): Promise<void> {
    const taskId = this.taskId();
    this.loadError.set(null);
    try {
      const comments = await this.tasksService.listComments(this.projectId(), taskId);
      // The answer about a task the page has left says nothing about this one.
      if (taskId === this.taskId()) {
        this.comments.set(comments);
      }
    } catch (error) {
      if (taskId === this.taskId()) {
        this.loadError.set(describeHttpError(error, 'No se pudieron cargar los comentarios.'));
      }
    }
  }
}
