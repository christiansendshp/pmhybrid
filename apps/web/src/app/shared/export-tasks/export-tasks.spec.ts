import { Component, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoardFilters, NO_FILTERS, groupCards } from '../../core/board.js';
import { DEFAULT_LIST, ListState } from '../../core/board-query.js';
import { EMPTY_HIERARCHY } from '../../core/hierarchy.service.js';
import { TaskCard, TaskTablePage, TasksService } from '../../core/tasks.service.js';
import { ExportTasks } from './export-tasks.js';

/** Only what the file and the paging read. */
const card = (id: string, status: TaskCard['status'] = 'PENDIENTE') =>
  ({
    id,
    externalId: id,
    title: `Task ${id}`,
    status,
    priority: null,
    assignee: null,
    reviewer: null,
    phaseId: null,
    epicId: null,
    computedProgress: 0,
    roadmapTable: 'ACTIVE',
    dependencyCounts: { total: 0, open: 0 },
    blockedReason: null,
    dueDate: null,
    estimatedDate: null,
    statusChangedAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
  }) as unknown as TaskCard;

const pageOf = (cards: TaskCard[], total: number): TaskTablePage => ({
  total,
  offset: 0,
  limit: 500,
  sort: 'createdAt',
  dir: 'asc',
  items: cards,
});

@Component({
  imports: [ExportTasks],
  template: `<app-export-tasks
    projectId="p1"
    [source]="source()"
    [filters]="filters()"
    [list]="list()"
    [hierarchy]="hierarchy"
    [lanes]="lanes()"
    [listTotal]="listTotal()"
  />`,
})
class Host {
  readonly source = signal<'board' | 'list'>('board');
  readonly filters = signal<BoardFilters>(NO_FILTERS);
  readonly list = signal<ListState>(DEFAULT_LIST);
  readonly cards = signal<TaskCard[]>([]);
  readonly listTotal = signal(0);
  readonly hierarchy = EMPTY_HIERARCHY;
  /** An ungrouped board of these cards. */
  readonly lanes = computed(() => groupCards(this.cards(), 'none', this.hierarchy));
}

describe('ExportTasks (Roadmap TASK-53)', () => {
  let table: ReturnType<typeof vi.fn>;
  let files: Blob[];
  let names: string[];

  beforeEach(() => {
    table = vi.fn().mockResolvedValue(pageOf([], 0));
    files = [];
    names = [];
    Object.defineProperty(URL, 'createObjectURL', {
      value: (blob: Blob) => (files.push(blob), 'blob:tasks'),
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    TestBed.configureTestingModule({
      providers: [{ provide: TasksService, useValue: { table } }],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  async function render(setUp: (host: Host) => void) {
    const fixture = TestBed.createComponent(Host);
    setUp(fixture.componentInstance);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const button = () => element.querySelector('button')!;
    /** Clicks, and waits for the pages to be read and the file to be made. */
    const press = async () => {
      button().click();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    };
    return { fixture, element, button, press };
  }

  /** The first column of each row of the file, without the header. */
  const idsIn = async (file: Blob) =>
    (await file.text())
      .trim()
      .split('\r\n')
      .slice(1)
      .map((row) => row.split(';')[0]);

  it('downloads the cards of the board as a CSV, column by column, without asking the server', async () => {
    const { press } = await render((host) =>
      host.cards.set([card('B', 'QA'), card('A', 'PENDIENTE')]),
    );

    await press();

    expect([names.length, files[0].type, await idsIn(files[0]), table.mock.calls.length]).toEqual([
      1,
      'text/csv;charset=utf-8',
      ['A', 'B'],
      0,
    ]);
    expect(names[0]).toMatch(/^tareas-proyecto-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it('reads every page of the list, with its filters and in its order', async () => {
    table
      .mockResolvedValueOnce(pageOf([card('C')], 2))
      .mockResolvedValueOnce(pageOf([card('A')], 2));
    const { press } = await render((host) => {
      host.source.set('list');
      host.listTotal.set(2);
      host.filters.set({ ...NO_FILTERS, status: 'QA', search: 'sync' });
      host.list.set({ sort: 'title', dir: 'desc', page: 3 });
    });

    await press();

    const asked = { q: 'sync', status: 'QA', sort: 'title', dir: 'desc', limit: 500 };
    expect([await idsIn(files[0]), table.mock.calls]).toEqual([
      ['C', 'A'],
      [
        ['p1', { ...asked, offset: 0 }],
        ['p1', { ...asked, offset: 1 }],
      ],
    ]);
  });

  it.each(['board', 'list'] as const)(
    'offers nothing to download when the %s keeps no task',
    async (source) => {
      const { button } = await render((host) => host.source.set(source));

      expect(button().disabled).toBe(true);
    },
  );

  it('cannot be pressed twice while the pages are being read', async () => {
    let answer!: (page: TaskTablePage) => void;
    table.mockReturnValue(new Promise<TaskTablePage>((resolve) => (answer = resolve)));
    const { button, press } = await render((host) => {
      host.source.set('list');
      host.listTotal.set(1);
    });

    await press();
    const during = [button().disabled, button().textContent?.trim()];
    await press();
    answer(pageOf([card('A')], 1));
    await press();

    expect([during, table.mock.calls.length]).toEqual([[true, 'Exportando…'], 1]);
  });

  it('says why it could not export, downloads nothing, and can be tried again', async () => {
    table.mockRejectedValueOnce(new Error('offline'));
    const { element, button, press } = await render((host) => {
      host.source.set('list');
      host.listTotal.set(1);
    });

    await press();

    expect([
      element.querySelector('[role="alert"]')?.textContent?.trim(),
      files.length,
      button().disabled,
    ]).toEqual(['No se pudieron exportar las tareas.', 0, false]);
  });
});
