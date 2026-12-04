import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskComment, TasksService } from '../../core/tasks.service.js';
import { TaskComments } from './task-comments.js';

function comment(overrides: Partial<TaskComment> = {}): TaskComment {
  return {
    id: 'c1',
    taskId: 't1',
    authorActorId: 'a1',
    body: 'The contract changed',
    createdAt: '2026-10-05T12:30:00.000Z',
    author: { id: 'a1', displayName: 'Ana García', kind: 'HUMAN' },
    ...overrides,
  };
}

const FROM_AGENT = comment({
  id: 'c2',
  authorActorId: 'a2',
  body: 'Done.\nSee the branch.',
  createdAt: '2026-10-06T09:00:00.000Z',
  author: { id: 'a2', displayName: 'Codex', kind: 'AI_AGENT' },
});

describe('TaskComments (Roadmap GAP-68)', () => {
  let listComments: ReturnType<typeof vi.fn>;
  let addComment: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    listComments = vi.fn().mockResolvedValue([comment(), FROM_AGENT]);
    addComment = vi.fn().mockResolvedValue(comment({ id: 'c3' }));
    TestBed.configureTestingModule({
      providers: [{ provide: TasksService, useValue: { listComments, addComment } }],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(TaskComments);
    fixture.componentRef.setInput('projectId', 'p1');
    fixture.componentRef.setInput('taskId', 't1');
    const settle = async () => {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      await fixture.whenStable();
    };
    await settle();
    const root = fixture.nativeElement as HTMLElement;
    const field = () => root.querySelector('textarea')!;
    const submit = () => root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const write = async (text: string) => {
      field().value = text;
      field().dispatchEvent(new Event('input'));
      await settle();
    };
    const send = async () => {
      submit().click();
      await settle();
    };
    const items = () => Array.from(root.querySelectorAll('li'));
    return { fixture, root, settle, field, submit, write, send, items };
  }

  it('lists the comments of the task in the order the API gives them', async () => {
    const { items } = await render();

    expect(listComments).toHaveBeenCalledWith('p1', 't1');
    expect(items().map((item) => item.querySelector('strong')?.textContent)).toEqual([
      'Ana García',
      'Codex',
    ]);
  });

  it('names who wrote each one, and whether a person or an agent', async () => {
    const { items } = await render();

    const agent = items()[1];

    expect([
      agent.querySelector('strong')?.textContent,
      agent.querySelector('.kind-badge')?.textContent?.trim(),
    ]).toEqual(['Codex', 'Agente IA']);
  });

  it('says when each one was written', async () => {
    const { root } = await render();

    expect(root.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-05T12:30:00.000Z');
  });

  it('keeps the lines of a comment as they were written', async () => {
    const { root } = await render();

    expect(root.querySelectorAll('.comments__body')[1].textContent).toBe('Done.\nSee the branch.');
  });

  it('says so when there are none', async () => {
    listComments.mockResolvedValue([]);
    const { root } = await render();

    expect(root.textContent).toContain('Todavía no hay comentarios.');
  });

  it('says why the comments could not be read, and still offers to write one', async () => {
    listComments.mockRejectedValue(new HttpErrorResponse({ status: 500 }));
    const { root, field } = await render();

    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'No se pudieron cargar los comentarios.',
    );
    expect(field()).not.toBeNull();
  });

  it('offers nothing to send while the field is blank', async () => {
    const { write, submit } = await render();

    await write('   ');

    expect(submit().disabled).toBe(true);
  });

  it('adds what was written, without the blank around it', async () => {
    const { write, send } = await render();

    await write('  Ready for review  ');
    await send();

    expect(addComment).toHaveBeenCalledWith('p1', 't1', 'Ready for review');
  });

  it('shows the thread as it is after adding to it', async () => {
    const added = comment({ id: 'c3', body: 'Ready for review' });
    listComments.mockResolvedValueOnce([comment()]).mockResolvedValue([comment(), added]);
    const { write, send, items } = await render();

    await write('Ready for review');
    await send();

    expect(items()).toHaveLength(2);
  });

  it('empties the field once the comment is saved', async () => {
    const { write, send, field } = await render();

    await write('Ready for review');
    await send();

    expect(field().value).toBe('');
  });

  it('keeps what was written, and says why, when it cannot be saved', async () => {
    addComment.mockRejectedValue(
      new HttpErrorResponse({ status: 404, error: { message: 'Task not found' } }),
    );
    const { root, write, send, field } = await render();

    await write('Ready for review');
    await send();

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(field().value).toBe('Ready for review');
  });

  it('sends a comment once, however often it is submitted while on its way', async () => {
    addComment.mockReturnValue(new Promise(() => {}));
    const { write, send, fixture } = await render();

    await write('Ready for review');
    await send();
    await fixture.componentInstance.send();

    expect(addComment).toHaveBeenCalledTimes(1);
  });

  it('shows the thread of the task it moves to, with an empty field', async () => {
    const { fixture, settle, write, field, items } = await render();
    await write('Meant for the first task');
    listComments.mockResolvedValue([comment({ id: 'c9', taskId: 't2' })]);

    fixture.componentRef.setInput('taskId', 't2');
    await settle();

    expect(items()).toHaveLength(1);
    expect(field().value).toBe('');
  });

  it('ignores the late answer about a task it has already left', async () => {
    let answer!: (comments: TaskComment[]) => void;
    listComments.mockReturnValueOnce(new Promise<TaskComment[]>((resolve) => (answer = resolve)));
    listComments.mockResolvedValue([]);
    const { fixture, settle, items } = await render();
    fixture.componentRef.setInput('taskId', 't2');
    await settle();

    answer([comment()]);
    await settle();

    expect(items()).toHaveLength(0);
  });
});
