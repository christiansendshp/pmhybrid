import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectWithSummary, ProjectsService } from '../../core/projects.service.js';
import { MyProjects, PROJECTS_CAP } from './my-projects.js';

function project(overrides: Partial<ProjectWithSummary> = {}): ProjectWithSummary {
  return {
    id: 'p1',
    name: 'Website Relaunch',
    description: 'New marketing site',
    repoUrl: null,
    docsPath: './site-docs',
    syncIntervalMinutes: 5,
    instantCloseMinutes: 5,
    staleAfterHours: 72,
    wipLimitDevelopment: null,
    wipLimitQa: null,
    wipLimitAgent: null,
    qaApprovalRequired: false,
    ledgerQaHandoff: false,
    progressRollupStrategy: 'EQUAL_WEIGHT_AVERAGE',
    status: 'ACTIVE',
    createdAt: '2026-09-01T09:00:00.000Z',
    lead: null,
    summary: {
      progress: 45.4,
      activeTasks: 3,
      overdueTasks: 1,
      activeAgents: 2,
      openConflicts: 0,
      lastSyncRun: {
        status: 'SUCCESS',
        startedAt: '2026-09-15T10:00:00.000Z',
        finishedAt: '2026-09-15T10:00:02.000Z',
      },
    },
    ...overrides,
  };
}

describe('MyProjects (brief §19)', () => {
  let listMine: ReturnType<typeof vi.fn>;
  let dialogOpen: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    listMine = vi.fn();
    dialogOpen = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ProjectsService, useValue: { listMine, create: vi.fn() } },
        { provide: MatDialog, useValue: { open: dialogOpen } },
      ],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(MyProjects);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return { fixture, root, text: () => (root.textContent ?? '').replace(/\s+/g, ' ') };
  }

  it('shows each project with its status, progress, active and overdue tasks, agents, conflicts and last sync', async () => {
    listMine.mockResolvedValue([project()]);

    const { root } = await render();
    const cells = Array.from(root.querySelectorAll('tbody tr:first-child td')).map((cell) =>
      (cell.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );

    expect(cells[0]).toContain('Website Relaunch');
    expect(cells[1]).toContain('Sin asignar');
    expect(cells.slice(2, 8)).toEqual(['Activo', '45%', '3', '1', '2', '0']);
    expect(cells[8]).toContain('correcta');
    expect(root.querySelector('a.projects__name')?.getAttribute('href')).toBe('/projects/p1');
    expect(root.querySelectorAll('td.alert')).toHaveLength(1);
  });

  it('shows the project lead, human or AI agent, when one is assigned (Roadmap GAP-32)', async () => {
    listMine.mockResolvedValue([
      project({ lead: { id: 'a2', displayName: 'ClaudeBot', kind: 'AI_AGENT' } }),
    ]);

    const { text } = await render();

    expect(text()).toContain('ClaudeBot');
    expect(text()).toContain('Agente IA');
  });

  it('says when a project has no tasks or has never synced', async () => {
    listMine.mockResolvedValue([
      project({
        status: 'PAUSED',
        summary: { ...project().summary, progress: null, lastSyncRun: null },
      }),
    ]);

    const { text } = await render();

    expect(text()).toContain('Pausado');
    expect(text()).toContain('Sin tareas');
    expect(text()).toContain('Nunca');
  });

  describe('with more projects than the list shows at first (Roadmap GAP-58)', () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) =>
        project({ id: `p${index}`, name: `Proyecto ${index}` }),
      );
    const rows = (root: HTMLElement) => root.querySelectorAll('.projects tbody tr').length;
    const more = (root: HTMLElement) =>
      root.querySelector<HTMLButtonElement>('.projects-more button');

    async function renderWith(count: number) {
      listMine.mockResolvedValue(many(count));
      return render();
    }

    it('shows the first ones only', async () => {
      const { root } = await renderWith(PROJECTS_CAP + 3);

      expect(rows(root)).toBe(PROJECTS_CAP);
    });

    it('does not promise every project while some are folded away (Roadmap BUG-32)', async () => {
      const { root } = await renderWith(PROJECTS_CAP + 3);

      expect(root.querySelector('.page-header__description')?.textContent?.trim()).toBe(
        'Los proyectos de los que eres miembro, los más recientes primero.',
      );
    });

    it('says how many there are and offers the rest', async () => {
      const { text } = await renderWith(PROJECTS_CAP + 3);

      expect(text()).toContain(
        `Mostrar 3 más Se muestran ${PROJECTS_CAP} de ${PROJECTS_CAP + 3} proyectos.`,
      );
    });

    it('shows every project once asked', async () => {
      const { root, fixture } = await renderWith(PROJECTS_CAP + 3);

      more(root)!.click();
      fixture.detectChanges();

      expect(rows(root)).toBe(PROJECTS_CAP + 3);
    });

    it('goes back to the first ones when asked', async () => {
      const { root, fixture } = await renderWith(PROJECTS_CAP + 3);

      more(root)!.click();
      fixture.detectChanges();
      more(root)!.click();
      fixture.detectChanges();

      expect(rows(root)).toBe(PROJECTS_CAP);
    });

    it('moves the keyboard to the first project that appeared when it shows every one (Roadmap BUG-33)', async () => {
      const { root, fixture } = await renderWith(PROJECTS_CAP + 3);

      more(root)!.focus();
      more(root)!.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement?.textContent?.trim()).toBe(`Proyecto ${PROJECTS_CAP}`);
    });

    it('keeps the keyboard on the button when it goes back to the first ones (Roadmap GAP-60)', async () => {
      const { root, fixture } = await renderWith(PROJECTS_CAP + 3);
      more(root)!.click();
      fixture.detectChanges();
      await fixture.whenStable();

      more(root)!.focus();
      more(root)!.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(more(root));
    });

    it('offers nothing when they all fit', async () => {
      const { root } = await renderWith(PROJECTS_CAP);

      expect(more(root)).toBeNull();
    });
  });

  it('explains the empty state', async () => {
    listMine.mockResolvedValue([]);

    const { text } = await render();

    expect(text()).toContain('Todavía no eres miembro de ningún proyecto.');
  });

  it('fills docsPath from the folder browser dialog (Roadmap GAP-27)', async () => {
    listMine.mockResolvedValue([]);
    dialogOpen.mockReturnValue({ afterClosed: () => of('C:\\Users\\me\\my-project-docs') });
    const fixture = TestBed.createComponent(MyProjects);
    fixture.detectChanges();
    await fixture.whenStable();
    const component = fixture.componentInstance;

    component.openCreateForm();
    component.browseDocsPath();

    expect(dialogOpen).toHaveBeenCalledTimes(1);
    expect(component.form.controls.docsPath.value).toBe('C:\\Users\\me\\my-project-docs');
    expect(component.form.controls.docsPath.dirty).toBe(true);
  });

  it('leaves docsPath untouched when the folder browser dialog is cancelled', async () => {
    listMine.mockResolvedValue([]);
    dialogOpen.mockReturnValue({ afterClosed: () => of(undefined) });
    const fixture = TestBed.createComponent(MyProjects);
    fixture.detectChanges();
    await fixture.whenStable();
    const component = fixture.componentInstance;

    component.openCreateForm();
    component.form.controls.docsPath.setValue('./kept-as-is');
    component.browseDocsPath();

    expect(component.form.controls.docsPath.value).toBe('./kept-as-is');
  });

  it('defaults the progress rollup strategy and sends the chosen one on create (Roadmap GAP-21)', async () => {
    listMine.mockResolvedValue([]);
    const create = vi.fn().mockResolvedValue(project());
    TestBed.overrideProvider(ProjectsService, {
      useValue: { listMine, create },
    });
    const fixture = TestBed.createComponent(MyProjects);
    fixture.detectChanges();
    await fixture.whenStable();
    const component = fixture.componentInstance;

    component.openCreateForm();
    expect(component.form.controls.progressRollupStrategy.value).toBe('EQUAL_WEIGHT_AVERAGE');

    component.form.setValue({
      name: 'New Project',
      description: '',
      docsPath: './new-docs',
      repoUrl: '',
      progressRollupStrategy: 'LEAF_EQUAL_WEIGHT',
    });
    await component.submit();

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ progressRollupStrategy: 'LEAF_EQUAL_WEIGHT' }),
    );
  });
});
