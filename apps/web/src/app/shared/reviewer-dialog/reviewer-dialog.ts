import { Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { actorKindLabel } from '../../core/actor-kind.js';
import type { TasksService } from '../../core/tasks.service.js';

export type ReviewerCandidate = Awaited<ReturnType<TasksService['reviewers']>>[number];

export interface ReviewerDialogData {
  /** The title of the task going to QA. */
  task: string;
  /** Who may be named: the members who can approve QA and did not develop the task. */
  reviewers: ReviewerCandidate[];
  /** The reviewer the task had before, if any. */
  previous: string | null;
}

/** The reviewer the task had before, else the only candidate there is, else nobody. */
function startingChoice({ reviewers, previous }: ReviewerDialogData): string {
  if (reviewers.some((candidate) => candidate.id === previous)) {
    return previous!;
  }
  return reviewers.length === 1 ? reviewers[0].id : '';
}

/**
 * Asks who reviews a task before it moves to QA, where the project requires an independent reviewer
 * (BR-013, Roadmap BUG-23). It closes with the id chosen, and with nothing when the person cancels.
 */
@Component({
  selector: 'app-reviewer-dialog',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
  ],
  templateUrl: './reviewer-dialog.html',
  styleUrl: './reviewer-dialog.scss',
})
export class ReviewerDialog {
  private readonly dialogRef =
    inject<MatDialogRef<ReviewerDialog, string | undefined>>(MatDialogRef);
  readonly data = inject<ReviewerDialogData>(MAT_DIALOG_DATA);

  readonly actorKindLabel = actorKindLabel;
  readonly reviewer = new FormControl(startingChoice(this.data), { nonNullable: true });

  confirm(): void {
    this.dialogRef.close(this.reviewer.value);
  }

  cancel(): void {
    this.dialogRef.close(undefined);
  }
}
