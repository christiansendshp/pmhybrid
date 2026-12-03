import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { actorKindLabel } from '../../core/actor-kind.js';
import { ledgerDivergenceText, ledgerDiverges } from '../../core/ledger-stage.js';
import { elapsedText, stageAgeText } from '../../core/stage-age.js';
import type { TaskCard } from '../../core/tasks.service.js';

/**
 * What a card of the board says under its progress (brief §15): its counts and dates, the notes on how
 * the work was recorded, why it is blocked, and the last thing the ledger said. The host takes no box of
 * its own, so these are laid out as the card's own rows.
 */
@Component({
  selector: 'app-card-facts',
  imports: [DatePipe, RouterLink],
  templateUrl: './card-facts.html',
  styleUrl: './card-facts.scss',
})
export class CardFacts {
  readonly card = input.required<TaskCard>();

  readonly kindLabel = actorKindLabel;
  readonly ledgerDiverges = ledgerDiverges;
  readonly divergenceText = ledgerDivergenceText;
  readonly stageAge = (card: TaskCard) => stageAgeText(card.status, card.statusChangedAt);

  /** The date a card shows: due, else estimated; overdue once past and not finished. */
  dateOf(card: TaskCard): { label: string; value: string; overdue: boolean } | null {
    const value = card.dueDate ?? card.estimatedDate;
    if (!value) {
      return null;
    }
    const overdue =
      card.dueDate !== null &&
      card.status !== 'TERMINADA' &&
      new Date(card.dueDate).getTime() < Date.now();
    return {
      label: overdue ? 'Vencida' : card.dueDate ? 'Vence' : 'Estimada',
      value,
      overdue,
    };
  }

  /** How long a blocked card has been blocked ("hace 3 d"), or null when the task does not say since when (Roadmap TASK-31). */
  blockedFor(card: TaskCard): string | null {
    return card.blockedSince ? elapsedText(card.blockedSince) : null;
  }
}
