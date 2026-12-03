import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectContext } from '../../core/project-context.js';
import { ProjectMembers } from '../../core/project-members.js';
import { Project, ProjectsService } from '../../core/projects.service.js';
import { TasksService } from '../../core/tasks.service.js';
import { ProjectSettings } from './project-settings.js';

const PROJECT: Project = {
  id: 'p1',
  name: 'Website Relaunch',
  description: 'New marketing site',
  repoUrl: 'https://example.test/site',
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
};

describe('ProjectSettings', () => {
  let update: ReturnType<typeof vi.fn>;
  let listMembers: ReturnType<typeof vi.fn>;
  let dialogOpen: ReturnType<typeof vi.fn>;
  let normalizeProjectTitles: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    update = vi.fn();
    listMembers = vi.fn().mockResolvedValue([]);
    dialogOpen = vi.fn();
    normalizeProjectTitles = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        ProjectContext,
        ProjectMembers,
        { provide: ProjectsService, useValue: { update, listMembers } },
        { provide: TasksService, useValue: { normalizeProjectTitles } },
        { provide: MatDialog, useValue: { open: dialogOpen } },
      ],
    });
  });

  function render(permissions: string[]) {
    const context = TestBed.inject(ProjectContext);
    context.project.set(PROJECT);
    context.permissions.set(permissions);
    const fixture = TestBed.createComponent(ProjectSettings);
    fixture.detectChanges();
    const text = () =>
      ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
    return { fixture, component: fixture.componentInstance, context, text };
  }

  it('shows the project settings, read-only without project.update', () => {
    const { component, text } = render([]);

    expect(component.form.getRawValue()).toMatchObject({
      name: 'Website Relaunch',
      status: 'ACTIVE',
      syncIntervalMinutes: 5,
      docsPath: './site-docs',
      progressRollupStrategy: 'EQUAL_WEIGHT_AVERAGE',
    });
    expect(component.form.disabled).toBe(true);
    expect(text()).toContain('para cambiarla necesitas permiso para editar el proyecto');
    expect(text()).not.toContain('Guardar configuración');
  });

  it('marks a form that can only be read, so that it stays legible instead of dimmed (Roadmap UX-02c)', () => {
    const { fixture } = render([]);

    expect(fixture.nativeElement.querySelector('form.settings--readonly')).not.toBeNull();
  });

  it('does not mark a form that can be changed (Roadmap UX-02c)', () => {
    const { fixture } = render(['project.update']);

    expect(fixture.nativeElement.querySelector('form.settings--readonly')).toBeNull();
  });

  it('saves trimmed settings, clears emptied optional fields and updates the project header', async () => {
    const { fixture, component, context, text } = render(['project.update']);
    update.mockResolvedValue({ ...PROJECT, name: 'Site 2.0', status: 'PAUSED', description: null });

    component.form.patchValue({ name: '  Site 2.0 ', status: 'PAUSED', description: '  ' });
    component.form.markAsDirty();
    await component.save();
    fixture.detectChanges();

    expect(update).toHaveBeenCalledWith('p1', {
      name: 'Site 2.0',
      description: null,
      status: 'PAUSED',
      syncIntervalMinutes: 5,
      instantCloseMinutes: 5,
      staleAfterHours: 72,
      wipLimitDevelopment: null,
      wipLimitQa: null,
      wipLimitAgent: null,
      qaApprovalRequired: false,
      ledgerQaHandoff: false,
      docsPath: './site-docs',
      repoUrl: 'https://example.test/site',
      progressRollupStrategy: 'EQUAL_WEIGHT_AVERAGE',
      leadActorId: null,
    });
    expect(context.project()?.name).toBe('Site 2.0');
    expect(component.form.pristine).toBe(true);
    expect(text()).toContain('Configuración guardada.');
  });

  describe('the advisory limits on the work in progress (Roadmap TASK-15)', () => {
    it('starts with no limit, says they never block a move, and saves the ones set', async () => {
      update.mockResolvedValue({ ...PROJECT, wipLimitDevelopment: 3, wipLimitQa: 2 });
      const { component, text } = render(['project.update']);

      expect(component.form.getRawValue()).toMatchObject({
        wipLimitDevelopment: null,
        wipLimitQa: null,
        wipLimitAgent: null,
      });
      expect(text()).toContain('Límites de trabajo en curso');
      expect(text()).toContain('nunca impiden mover una tarea');

      component.form.patchValue({ wipLimitDevelopment: 3, wipLimitQa: 2 });
      component.form.markAsDirty();
      await component.save();

      expect(update).toHaveBeenCalledWith(
        'p1',
        expect.objectContaining({ wipLimitDevelopment: 3, wipLimitQa: 2, wipLimitAgent: null }),
      );
    });

    it('clears a limit that was set when its field is emptied', async () => {
      update.mockResolvedValue(PROJECT);
      const { component } = render(['project.update']);
      component.form.patchValue({ wipLimitAgent: 4 });
      component.form.patchValue({ wipLimitAgent: null });
      component.form.markAsDirty();

      await component.save();

      expect(update).toHaveBeenCalledWith('p1', expect.objectContaining({ wipLimitAgent: null }));
    });

    it('refuses a limit that is not a whole number from 1 to 999', async () => {
      const { component } = render(['project.update']);

      for (const value of [0, 1000, 2.5, -3]) {
        component.form.patchValue({ wipLimitDevelopment: value });
        expect(component.form.controls.wipLimitDevelopment.invalid, String(value)).toBe(true);
      }
      for (const value of [1, 999, null]) {
        component.form.patchValue({ wipLimitDevelopment: value });
        expect(component.form.controls.wipLimitDevelopment.invalid, String(value)).toBe(false);
      }
      component.form.patchValue({ wipLimitDevelopment: 0 });
      component.form.markAsDirty();
      await component.save();
      expect(update).not.toHaveBeenCalled();
    });

    it('shows the limits the project has', () => {
      const context = TestBed.inject(ProjectContext);
      context.project.set({ ...PROJECT, wipLimitDevelopment: 5, wipLimitQa: 2, wipLimitAgent: 1 });
      context.permissions.set(['project.update']);
      const fixture = TestBed.createComponent(ProjectSettings);
      fixture.detectChanges();

      expect(fixture.componentInstance.form.getRawValue()).toMatchObject({
        wipLimitDevelopment: 5,
        wipLimitQa: 2,
        wipLimitAgent: 1,
      });
    });
  });

  it('offers project members (human and AI agent) as lead candidates and saves the choice (Roadmap GAP-32)', async () => {
    listMembers.mockResolvedValue([
      { actorId: 'a1', actor: { id: 'a1', displayName: 'Jane', kind: 'HUMAN' } },
      { actorId: 'a2', actor: { id: 'a2', displayName: 'ClaudeBot', kind: 'AI_AGENT' } },
    ]);
    // The page loads them (Roadmap GAP-57); the section only shows that copy.
    await TestBed.inject(ProjectMembers).load('p1');
    const { component, context, fixture } = render(['project.update']);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(listMembers).toHaveBeenCalledTimes(1);
    expect(component.members()).toEqual([
      { actorId: 'a1', actor: { id: 'a1', displayName: 'Jane', kind: 'HUMAN' } },
      { actorId: 'a2', actor: { id: 'a2', displayName: 'ClaudeBot', kind: 'AI_AGENT' } },
    ]);

    update.mockResolvedValue({
      ...PROJECT,
      lead: { id: 'a2', displayName: 'ClaudeBot', kind: 'AI_AGENT' },
    });
    component.form.patchValue({ leadActorId: 'a2' });
    component.form.markAsDirty();
    await component.save();

    expect(update).toHaveBeenCalledWith('p1', expect.objectContaining({ leadActorId: 'a2' }));
    expect(context.project()?.lead).toMatchObject({ id: 'a2', kind: 'AI_AGENT' });
  });

  it('changes the progress rollup strategy and saves it (Roadmap GAP-21)', async () => {
    const { component, context } = render(['project.update']);
    update.mockResolvedValue({ ...PROJECT, progressRollupStrategy: 'LEAF_EQUAL_WEIGHT' });

    component.form.patchValue({ progressRollupStrategy: 'LEAF_EQUAL_WEIGHT' });
    component.form.markAsDirty();
    await component.save();

    expect(update).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ progressRollupStrategy: 'LEAF_EQUAL_WEIGHT' }),
    );
    expect(context.project()?.progressRollupStrategy).toBe('LEAF_EQUAL_WEIGHT');
  });

  it('edits the threshold of an instant close, between one minute and a day (Roadmap TASK-12)', async () => {
    update.mockResolvedValue({ ...PROJECT, instantCloseMinutes: 30 });
    const { component, text } = render(['project.update']);

    expect(component.form.getRawValue().instantCloseMinutes).toBe(5);
    expect(text()).toContain('Cierre inmediato (minutos)');

    for (const invalid of [0, 1441, 2.5]) {
      component.form.patchValue({ instantCloseMinutes: invalid });
      expect(component.form.controls.instantCloseMinutes.invalid).toBe(true);
    }
    component.form.patchValue({ instantCloseMinutes: 30 });
    component.form.markAsDirty();
    await component.save();

    expect(update).toHaveBeenCalledWith('p1', expect.objectContaining({ instantCloseMinutes: 30 }));
  });

  it('edits the hours without activity after which a task in development is stale, between one hour and a year (Roadmap TASK-45)', async () => {
    update.mockResolvedValue({ ...PROJECT, staleAfterHours: 120 });
    const { component, text } = render(['project.update']);

    expect(component.form.getRawValue().staleAfterHours).toBe(72);
    expect(text()).toContain('Sin actividad en desarrollo (horas)');

    for (const invalid of [0, 8761, 2.5]) {
      component.form.patchValue({ staleAfterHours: invalid });
      expect(component.form.controls.staleAfterHours.invalid).toBe(true);
    }
    component.form.patchValue({ staleAfterHours: 120 });
    component.form.markAsDirty();
    await component.save();

    expect(update).toHaveBeenCalledWith('p1', expect.objectContaining({ staleAfterHours: 120 }));
  });

  it('refuses invalid settings and shows why a save failed', async () => {
    const { fixture, component, text } = render(['project.update']);

    component.form.patchValue({ docsPath: ' ', syncIntervalMinutes: 0 });
    await component.save();
    expect(update).not.toHaveBeenCalled();

    update.mockRejectedValue(
      new HttpErrorResponse({ status: 403, error: { message: 'Forbidden' } }),
    );
    component.form.patchValue({ docsPath: './site-docs', syncIntervalMinutes: 10 });
    component.form.markAsDirty();
    await component.save();
    fixture.detectChanges();

    expect(component.errorMessage()).toBeTruthy();
    expect(text()).not.toContain('Configuración guardada.');
  });

  it('offers "Explorar…" only when editable, and it fills docsPath from the dialog (Roadmap GAP-27)', () => {
    dialogOpen.mockReturnValue({ afterClosed: () => of('C:\\repos\\site-docs') });
    const { component, text } = render(['project.update']);

    expect(text()).toContain('Explorar…');
    component.browseDocsPath();

    expect(dialogOpen).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ data: { initialPath: './site-docs' } }),
    );
    expect(component.form.controls.docsPath.value).toBe('C:\\repos\\site-docs');
    expect(component.form.controls.docsPath.dirty).toBe(true);
  });

  it('hides "Explorar…" without project.update', () => {
    const { text } = render([]);

    expect(text()).not.toContain('Explorar…');
  });

  describe('long titles (Roadmap GAP-39e)', () => {
    it('offers the action only with project.update', () => {
      expect(render([]).text()).not.toContain('Normalizar títulos largos');
      expect(render(['project.update']).text()).toContain('Normalizar títulos largos');
    });

    it('queues them and says so, in the background', async () => {
      normalizeProjectTitles.mockResolvedValue({ retried: 1, queued: 4, processing: true });
      const { fixture, component, text } = render(['project.update']);

      await component.normalizeTitles();
      fixture.detectChanges();

      expect(normalizeProjectTitles).toHaveBeenCalledWith('p1');
      expect(text()).toContain(
        'En cola: 4 nuevas y 1 para reintentar. Se procesan en segundo plano.',
      );
    });

    it('says they wait when the LLM is not ready', async () => {
      normalizeProjectTitles.mockResolvedValue({ retried: 0, queued: 3, processing: false });
      const { fixture, component, text } = render(['project.update']);

      await component.normalizeTitles();
      fixture.detectChanges();

      expect(text()).toContain('Quedaron en espera 3 tareas: la IA no está lista');
    });

    it('says when there is nothing to do', async () => {
      normalizeProjectTitles.mockResolvedValue({ retried: 0, queued: 0, processing: true });
      const { fixture, component, text } = render(['project.update']);

      await component.normalizeTitles();
      fixture.detectChanges();

      expect(text()).toContain('No hay títulos largos pendientes.');
    });

    it('shows why it could not ask', async () => {
      normalizeProjectTitles.mockRejectedValue(
        new HttpErrorResponse({
          status: 403,
          error: { message: 'Missing permission: project.update' },
        }),
      );
      const { fixture, component, text } = render(['project.update']);

      await component.normalizeTitles();
      fixture.detectChanges();

      expect(text()).toContain(
        'Tu rol no permite cambiar la configuración del proyecto (falta el permiso project.update).',
      );
    });
  });

  describe('the reviewer rules for a move to QA (Roadmap SUBTASK-09.2)', () => {
    it('starts off, and says what it asks of a move to QA and of a document that closes a task in QA', () => {
      const { component, text } = render(['project.update']);

      expect(component.form.getRawValue().qaApprovalRequired).toBe(false);
      expect(text()).toContain('Revisión en QA');
      expect(text()).toContain('que no sea quien la desarrolló');
      expect(text()).toContain('queda un conflicto');
    });

    it('saves it turned on', async () => {
      update.mockResolvedValue({ ...PROJECT, qaApprovalRequired: true });
      const { component } = render(['project.update']);

      component.form.patchValue({ qaApprovalRequired: true });
      component.form.markAsDirty();
      await component.save();

      expect(update).toHaveBeenCalledWith(
        'p1',
        expect.objectContaining({ qaApprovalRequired: true }),
      );
    });

    it('shows a project that has it on as on', () => {
      const context = TestBed.inject(ProjectContext);
      context.project.set({ ...PROJECT, qaApprovalRequired: true });
      context.permissions.set(['project.update']);
      const fixture = TestBed.createComponent(ProjectSettings);
      fixture.detectChanges();

      expect(fixture.componentInstance.form.getRawValue().qaApprovalRequired).toBe(true);
    });
  });

  describe('the QA handoff in the ledger (Roadmap TASK-08)', () => {
    it('starts off, and says what it writes and which skill it needs', () => {
      const { component, text } = render(['project.update']);

      expect(component.form.getRawValue().ledgerQaHandoff).toBe(false);
      expect(text()).toContain('Escribir el paso a QA en el Agentslog del proyecto');
      expect(text()).toContain('admite el estado REVIEW');
    });

    it('saves it turned on', async () => {
      update.mockResolvedValue({ ...PROJECT, ledgerQaHandoff: true });
      const { component } = render(['project.update']);

      component.form.patchValue({ ledgerQaHandoff: true });
      component.form.markAsDirty();
      await component.save();

      expect(update).toHaveBeenCalledWith('p1', expect.objectContaining({ ledgerQaHandoff: true }));
    });

    it('shows a project that has it on as on', () => {
      const context = TestBed.inject(ProjectContext);
      context.project.set({ ...PROJECT, ledgerQaHandoff: true });
      context.permissions.set(['project.update']);
      const fixture = TestBed.createComponent(ProjectSettings);
      fixture.detectChanges();

      expect(fixture.componentInstance.form.getRawValue().ledgerQaHandoff).toBe(true);
    });
  });
});
