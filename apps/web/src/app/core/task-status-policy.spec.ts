import { describe, expect, it } from 'vitest';
import {
  KANBAN_STATUSES,
  LEGAL_NEXT_STATUSES,
  TRANSITION_PERMISSIONS,
  canAssign,
  canDragAny,
  canTransition,
  isDraggableTransition,
  statusLabel,
} from './task-status-policy.js';

describe('isDraggableTransition', () => {
  it('allows dragging a card forward through the board', () => {
    expect(isDraggableTransition('ASIGNADA', 'EN_DESARROLLO')).toBe(true);
    expect(isDraggableTransition('EN_DESARROLLO', 'QA')).toBe(true);
    expect(isDraggableTransition('QA', 'TERMINADA')).toBe(true);
  });

  it('allows QA rejection and reopening a terminated task', () => {
    expect(isDraggableTransition('QA', 'EN_DESARROLLO')).toBe(true);
    expect(isDraggableTransition('TERMINADA', 'EN_DESARROLLO')).toBe(true);
    expect(isDraggableTransition('TERMINADA', 'QA')).toBe(true);
  });

  it('never allows dropping into PENDIENTE or ASIGNADA — those need a deliberate assign/unassign action', () => {
    expect(isDraggableTransition('ASIGNADA', 'PENDIENTE')).toBe(false);
    expect(isDraggableTransition('EN_DESARROLLO', 'ASIGNADA')).toBe(false);
    expect(isDraggableTransition('PENDIENTE', 'ASIGNADA')).toBe(false);
  });

  it('rejects a transition the policy does not define at all', () => {
    expect(isDraggableTransition('PENDIENTE', 'TERMINADA')).toBe(false);
    expect(isDraggableTransition('QA', 'PENDIENTE')).toBe(false);
  });
});

describe('statusLabel', () => {
  it('replaces the underscore with a space, keeping the Spanish domain term verbatim', () => {
    expect(statusLabel('EN_DESARROLLO')).toBe('EN DESARROLLO');
    expect(statusLabel('QA')).toBe('QA');
  });
});

describe('the permission of each move (Roadmap BUG-25)', () => {
  it('names a key for every legal move and for no other one', () => {
    for (const from of KANBAN_STATUSES) {
      expect(Object.keys(TRANSITION_PERMISSIONS[from]).sort()).toEqual(
        [...LEGAL_NEXT_STATUSES[from]].sort(),
      );
    }
  });

  it('lets a role make a legal move only with its key', () => {
    const developer = ['task.write', 'task.assign', 'task.status.transition'];
    expect(canTransition('EN_DESARROLLO', 'QA', developer)).toBe(true);
    expect(canTransition('QA', 'TERMINADA', developer)).toBe(false);
    expect(canTransition('TERMINADA', 'EN_DESARROLLO', developer)).toBe(false);
    expect(canTransition('PENDIENTE', 'TERMINADA', ['task.qa.approve'])).toBe(false);
  });

  it('lets a card be picked up only by a role that holds a key of some drag', () => {
    expect(canDragAny([])).toBe(false);
    expect(canDragAny(['task.write', 'task.assign'])).toBe(false);
    expect(canDragAny(['task.qa.approve'])).toBe(true);
  });

  it('asks for the locked-reassign key while the task is in development (brief §7)', () => {
    expect(canAssign('ASIGNADA', ['task.assign'])).toBe(true);
    expect(canAssign('EN_DESARROLLO', ['task.assign'])).toBe(false);
    expect(canAssign('EN_DESARROLLO', ['task.reassign.locked'])).toBe(true);
  });
});
